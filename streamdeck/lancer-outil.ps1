# Touches « Envoi iPhone » et « Mon livre » de la page d'accueil du Stream Deck (2026-12-07) : ouvrent un outil local
# sans jamais en lancer un second.
#
#   powershell -NoProfile -File streamdeck/lancer-outil.ps1 -Outil transfert|apprentissage [-Simulation]
#
# Un outil est « déjà ouvert » quand son port écoute (3200 pour l'envoi, 3300 pour le livre). Ouvert : l'envoi ne fait
# rien de plus (sa page sert à l'iPhone) ; le livre montre seulement sa page dans le navigateur. Fermé : on lance son
# .cmd dans sa propre fenêtre (la fermer arrête l'outil), qui ouvre lui-même le navigateur pour le livre.
# Le verrou tient jusqu'à ce que le port réponde : deux appuis rapprochés pendant le démarrage ne lancent qu'un outil.
# Compte rendu du dernier appui : %TEMP%\lancer-outil.log.
param([Parameter(Mandatory)][ValidateSet('transfert', 'apprentissage')][string]$Outil, [switch]$Simulation)

$outils = @{
  transfert     = @{ Nom = 'Envoi des rushs iPhone'; Port = 3200; Cmd = 'D:\Stream\Pilotage\transfert.cmd'; PageSiOuvert = $null }
  apprentissage = @{ Nom = "Livre d'apprentissage"; Port = 3300; Cmd = 'D:\Stream\Apprentissage\interface.cmd'; PageSiOuvert = 'http://localhost:3300' }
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
  for ($i = 0; $i -lt 60 -and -not (& $ecoute); $i++) { Start-Sleep -Milliseconds 500 }
  if (& $ecoute) { return "$($o.Nom) : ouvert" }
  return "$($o.Nom) : lancé, mais le port $($o.Port) ne répond pas après 30 s"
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
