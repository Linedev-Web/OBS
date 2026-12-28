/* Bannières des projets du client pendant ses lives (sa demande, 2026-12-28 : « des bannières qui arrivent de temps en
   temps […] un peu comme de la publicité pour mes projets »). Twitch et YouTube seulement, jamais l'image TikTok.
   Affichées par commun/bannieres.js ; relu toutes les 30 s : une modification se voit sans toucher à OBS.
     actif            : false = aucune bannière.
     premiere_min     : minutes de jeu avant la première.
     toutes_les_min   : minutes entre deux.
     duree_s          : secondes à l'écran.
     liste            : elles passent à tour de rôle. mot = la phrase écrite à la main, nom = en grand, adresse = à retenir,
                        image = dans bannieres/ (440 × 336, hors git comme toutes les images). */
window.BANNIERES = {
  actif: false,
  premiere_min: 5,
  toutes_les_min: 12,
  duree_s: 12,
  liste: [
    { id: 'serveurliste', mot: 'Tu cherches un serveur ?', nom: 'ServeurListe', adresse: 'serveurliste.com', image: 'serveurliste.jpg' },
    { id: 'rainbow', mot: 'Un site pour ton serveur ?', nom: 'Rainbow', adresse: 'lank.li/theme-rainbow', image: 'rainbow.jpg' },
    { id: 'zodpress', mot: 'Mon autre thème, huit styles', nom: 'ZodPress', adresse: 'lank.li/theme-zodpress', image: 'zodpress.jpg' },
  ],
};
