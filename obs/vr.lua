-- Casque VR du live gaming (2026-12-28), ajouté à la seule collection Live — Gaming par obs/generer.mjs.
--
-- 1. La source « Casque VR » (module OpenVR Capture) n'est affichée que si SteamVR tourne : affichée sans lui, elle
--    essaie de le joindre deux fois par seconde et OBS tombe de 60 à 50 images par seconde (mesuré le 2026-12-28).
-- 2. « Son du jeu VR » suit le jeu ouvert, quel qu'il soit : le premier programme de la bibliothèque Steam qui a une
--    fenêtre (tout jeu VR en garde une sur l'écran du PC). Le son du jeu part dans le casque, pas dans les enceintes :
--    le prendre au programme évite d'y mêler Discord et les alertes, qui jouent aussi dans le casque.
-- 3. Couper « Capture du jeu » (touche « Son du jeu » du Stream Deck) coupe aussi le son du jeu VR : une seule touche.
local obs = obslua
local ffi = require("ffi")

local SCENE_CASQUE, SOURCE_CASQUE, SOURCE_SON = "Vue du casque", "Casque VR", "Son du jeu VR"
local SOURCE_JEU = "Capture du jeu"
local PERIODE_MS, PERIODE_MUET_MS = 1500, 250
-- Programmes de la bibliothèque Steam qui ne sont pas des jeux.
local EXCLUS = { "\\steamvr\\", "\\wallpaper_engine\\", "\\vroid studio\\", "\\steamworks shared\\" }

ffi.cdef[[
typedef void* HANDLE; typedef void* HWND; typedef unsigned long DWORD; typedef int BOOL; typedef unsigned short WCHAR;
typedef struct { DWORD dwSize; DWORD cntUsage; DWORD th32ProcessID; uintptr_t th32DefaultHeapID; DWORD th32ModuleID;
  DWORD cntThreads; DWORD th32ParentProcessID; long pcPriClassBase; DWORD dwFlags; char szExeFile[260]; } PROCESSENTRY32;
HANDLE CreateToolhelp32Snapshot(DWORD, DWORD); BOOL Process32First(HANDLE, PROCESSENTRY32*); BOOL Process32Next(HANDLE, PROCESSENTRY32*);
BOOL CloseHandle(HANDLE); HANDLE OpenProcess(DWORD, BOOL, DWORD); BOOL QueryFullProcessImageNameW(HANDLE, DWORD, WCHAR*, DWORD*);
int WideCharToMultiByte(unsigned int, DWORD, const WCHAR*, int, char*, int, const char*, BOOL*);
HWND GetTopWindow(HWND); HWND GetWindow(HWND, unsigned int); BOOL IsWindowVisible(HWND);
DWORD GetWindowThreadProcessId(HWND, DWORD*); int GetWindowTextW(HWND, WCHAR*, int); int GetClassNameW(HWND, WCHAR*, int);
]]
local noyau, fenetres = ffi.load("kernel32"), ffi.load("user32")
local AUCUN = ffi.cast("HANDLE", -1)
local texteW, texte8 = ffi.new("WCHAR[1024]"), ffi.new("char[4096]")

local function utf8(n)
	if n <= 0 then return "" end
	local l = noyau.WideCharToMultiByte(65001, 0, texteW, n, texte8, 4096, nil, nil)
	return ffi.string(texte8, l)
end

local function steamvrOuvert()
	local liste = noyau.CreateToolhelp32Snapshot(2, 0)
	if liste == AUCUN then return false end
	local p = ffi.new("PROCESSENTRY32")
	p.dwSize = ffi.sizeof("PROCESSENTRY32")
	local trouve = false
	local suite = noyau.Process32First(liste, p)
	while suite ~= 0 do
		if ffi.string(p.szExeFile):lower() == "vrcompositor.exe" then trouve = true break end
		suite = noyau.Process32Next(liste, p)
	end
	noyau.CloseHandle(liste)
	return trouve
end

local function cheminDe(pid)
	local h = noyau.OpenProcess(0x1000, 0, pid)
	if h == nil then return "" end
	local n = ffi.new("DWORD[1]", 1024)
	local ok = noyau.QueryFullProcessImageNameW(h, 0, texteW, n)
	noyau.CloseHandle(h)
	return ok ~= 0 and utf8(tonumber(n[0])) or ""
end

local function estUnJeu(chemin)
	local c = chemin:lower()
	if not c:find("\\steamapps\\common\\", 1, true) then return false end
	for _, e in ipairs(EXCLUS) do if c:find(e, 1, true) then return false end end
	return true
end

-- « titre:classe:programme », comme OBS l'écrit (# et : codés).
local function coder(t) return (t:gsub("#", "#22"):gsub(":", "#3A")) end

--- Jeux Steam ouverts, du premier plan vers l'arrière : { programme, fenetre }.
local function jeuxOuverts()
	local jeux, vus = {}, {}
	local pid = ffi.new("DWORD[1]")
	local h = fenetres.GetTopWindow(nil)
	while h ~= nil do
		if fenetres.IsWindowVisible(h) ~= 0 then
			local titre = utf8(fenetres.GetWindowTextW(h, texteW, 1024))
			if titre ~= "" then
				fenetres.GetWindowThreadProcessId(h, pid)
				local id = tonumber(pid[0])
				if not vus[id] then
					vus[id] = true
					local chemin = cheminDe(id)
					if estUnJeu(chemin) then
						local classe = utf8(fenetres.GetClassNameW(h, texteW, 1024))
						local programme = chemin:match("([^\\]+)$")
						jeux[#jeux + 1] = { programme = programme, fenetre = coder(titre) .. ":" .. coder(classe) .. ":" .. coder(programme) }
					end
				end
			end
		end
		h = fenetres.GetWindow(h, 2)
	end
	return jeux
end

local function montrerCasque(visible)
	local source = obs.obs_get_source_by_name(SCENE_CASQUE)
	if source == nil then return end
	local el = obs.obs_scene_find_source(obs.obs_scene_from_source(source), SOURCE_CASQUE)
	if el ~= nil and obs.obs_sceneitem_visible(el) ~= visible then
		obs.obs_sceneitem_set_visible(el, visible)
		obs.script_log(obs.LOG_INFO, visible and "SteamVR ouvert : vue du casque affichée" or "SteamVR fermé : vue du casque en veille")
	end
	obs.obs_source_release(source)
end

local function suivreSon()
	local jeux = jeuxOuverts()
	if #jeux == 0 then return end
	local source = obs.obs_get_source_by_name(SOURCE_SON)
	if source == nil then return end
	local reglages = obs.obs_source_get_settings(source)
	local actuel = obs.obs_data_get_string(reglages, "window"):match("([^:]*)$")
	local garde = false
	for _, j in ipairs(jeux) do if coder(j.programme) == actuel then garde = true end end
	if not garde then
		obs.obs_data_set_string(reglages, "window", jeux[1].fenetre)
		obs.obs_source_update(source, reglages)
		obs.script_log(obs.LOG_INFO, "son du jeu VR : " .. jeux[1].programme)
	end
	obs.obs_data_release(reglages)
	obs.obs_source_release(source)
end

local function battre()
	local ouvert = steamvrOuvert()
	montrerCasque(ouvert)
	if ouvert then suivreSon() end
end

local function suivreMuet()
	local jeu, son = obs.obs_get_source_by_name(SOURCE_JEU), obs.obs_get_source_by_name(SOURCE_SON)
	if jeu ~= nil and son ~= nil then
		local muet = obs.obs_source_muted(jeu)
		if obs.obs_source_muted(son) ~= muet then obs.obs_source_set_muted(son, muet) end
	end
	obs.obs_source_release(jeu)
	obs.obs_source_release(son)
end

function script_description()
	return "Casque VR : la vue du casque ne s'affiche que si SteamVR tourne, et « Son du jeu VR » suit le jeu ouvert."
end

function script_load(settings)
	obs.timer_add(battre, PERIODE_MS)
	obs.timer_add(suivreMuet, PERIODE_MUET_MS)
end
