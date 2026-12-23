# Touches « Envoi iPhone », « Mon livre » et « Cockpit » de la page d'accueil du Stream Deck (2026-12-07) : ouvrent un outil local
# sans jamais en lancer un second.
#
#   powershell -NoProfile -File streamdeck/lancer-outil.ps1 -Outil transfert|apprentissage|cockpit [-Simulation]
#
# Un outil est « déjà ouvert » quand son port écoute (3200 pour l'envoi, 3300 pour le livre, 3000 pour le cockpit).
# Ouvert : l'envoi ne fait rien de plus (sa page sert à l'iPhone) ; le livre et le cockpit montrent seulement leur page. Fermé : on lance son
# .cmd dans sa propre fenêtre (la fermer arrête l'outil). Le livre ouvre lui-même le navigateur ; cockpit.cmd ne le fait pas
# (2026-12-23) : sa page s'ouvre ici dès que le port répond (`PageAuDepart`), jusqu'à 5 min après l'appui, le temps de
# télécharger une nouvelle version.
# Le verrou tient jusqu'à ce que le port réponde : deux appuis rapprochés pendant le démarrage ne lancent qu'un outil.
# Compte rendu du dernier appui : %TEMP%\lancer-outil.log.
param([Parameter(Mandatory)][ValidateSet('transfert', 'apprentissage', 'cockpit')][string]$Outil, [switch]$Simulation)

$outils = @{
  transfert     = @{ Nom = 'Envoi des rushs iPhone'; Port = 3200; Cmd = 'D:\Stream\Pilotage\transfert.cmd'; PageSiOuvert = $null }
  apprentissage = @{ Nom = "Livre d'apprentissage"; Port = 3300; Cmd = 'D:\Stream\Apprentissage\interface.cmd'; PageSiOuvert = 'http://localhost:3300' }
  cockpit       = @{ Nom = 'Cockpit'; Port = 3000; Cmd = 'D:\Stream\Pilotage\cockpit.cmd'; PageSiOuvert = 'http://localhost:3000'; PageAuDepart = 'http://localhost:3000'; Attente = 300 }
}
$o = $outils[$Outil]
$ecoute = { [bool](Get-NetTCPConnection -LocalPort $o.Port -State Listen -ErrorAction SilentlyContinue) }

function Agir {
  if (& $ecoute) {
    if (-not $o.PageSiOuvert) { return "$($o.Nom) : déjà ouvert, rien de plus" }
    if ($Simulation) { return "$($o.Nom) : déjà ouvert, montrerait $($o.PageSiOuvert)" }
    Start-Process $o.PageSiOuvert
    return "$($o.Nom) : déjà ouvert, page montrée"
  }
  if (-not (Test-Path $o.Cmd)) { return "$($o.Nom) : introuvable ($($o.Cmd))" }
  if ($Simulation) { return "$($o.Nom) : serait ouvert" }
  Start-Process -FilePath $env:ComSpec -ArgumentList '/c', "`"$($o.Cmd)`"" -WorkingDirectory (Split-Path $o.Cmd)
  $attente = if ($o.Attente) { $o.Attente } else { 30 }
  for ($i = 0; $i -lt 2 * $attente -and -not (& $ecoute); $i++) { Start-Sleep -Milliseconds 500 }
  if (-not (& $ecoute)) { return "$($o.Nom) : lancé, mais le port $($o.Port) ne répond pas après $attente s" }
  if ($o.PageAuDepart) { Start-Process $o.PageAuDepart }
  return "$($o.Nom) : ouvert"
}

$verrou = New-Object System.Threading.Mutex($false, "Local\StreamDeck-Outil-$Outil")
if (-not $verrou.WaitOne(0)) { 'Un appui précédent est encore en cours : rien de plus.'; exit }
try {
  $journal = @("Appui du $(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')", (Agir))
  $journal | Set-Content -Path (Join-Path $env:TEMP 'lancer-outil.log') -Encoding UTF8
  $journal
} finally {
  $verrou.ReleaseMutex()
}
