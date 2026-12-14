# Cursus Honorum : Ludus Insidiarum

Jeu de plateforme à construire puis à courir, façon *Ultimate Chicken Horse*, dans la Rome des honneurs. À chaque manche, on prend une carte, on pose son objet sur le niveau, puis tout le monde court au drapeau. Jusqu'à quatre joueurs sur un seul écran, ou contre des IA à trois niveaux.

**Jouer : https://cursus-honorum-ludus-insidiarum.vercel.app**

Hommage amateur, gratuit et sans lien avec les auteurs d'*Ultimate Chicken Horse*. Une salle parmi [La salle de jeux](https://salle-de-jeux-louis.vercel.app).

## Une manche

1. **Cartes** : chacun choisit un objet. Une carte prise disparaît pour les autres.
2. **Pose** : chacun place son objet, en même temps, sur le niveau. Les objets s'accumulent d'une manche à l'autre, seize au plus.
3. **Course** : décompte, puis tous courent vers le drapeau. Un mort est hors de la manche.
4. **Bilan** : les points tombent, puis on recommence jusqu'au score voulu.

## Les objets

| Famille | Objets |
|---|---|
| Construit | Pont, Dalle, Escalier, Corniche |
| Anime | Ressort, Zéphyr (ventilateur), Tapis |
| Attaque | Pointes, Arbalète, Baliste |
| Détruit | Foudre (efface les objets de la zone) |

## Les points

- Drapeau : 3 points au premier, 1 aux suivants (réglable).
- Un adversaire tué par votre piège : 2 points, une fois par manche et par poseur (réglable).
- Au premier qui atteint 10 points (réglable de 3 à 30), seul en tête ; passé la trentième manche, celui qui mène l'emporte. Par équipes à quatre : J1 + J3 contre J2 + J4.

## Le parcours

Un hub en forme d'arbre : on se pose sur le portail du niveau voulu ; un décompte de 3 secondes démarre au premier contact (le quitter l'annule). À deux ou plus, on vise le même portail, sinon le hasard choisit parmi les portails visés. Cinq niveaux (Forum Romain, Aqueduc, Castrum, Colisée, Via Appia), puis un sixième, le Cursus Honorum, qui s'ouvre quand les cinq autres sont faits : six drapeaux étagés, plus on monte, plus ils rapportent.

## Commandes

| | Clavier | Manette |
|---|---|---|
| Déplacer, choisir | ZQSD ou flèches | stick ou croix |
| Sauter, prendre, poser | Espace, F ou Entrée | A |
| Courir (maintenu) | Maj, E (J2 : Maj droite, Ctrl droit) | B, gâchette ou épaule |
| Tourner l'objet | G, R ou Maj | B |
| Pause | Échap, ou le bouton en haut à gauche | Start |

À deux au clavier : J1 joue avec ZQSD + Espace + G (E ou Maj gauche pour courir), J2 avec les flèches + Entrée + Maj droite. Une manette est reconnue dès qu'elle est branchée et qu'on appuie sur un bouton. Le menu Pause (commun aux jeux de la salle) règle le son, la difficulté des IA, les records et la sauvegarde, plus deux règles du jeu (voir ci-dessous).

### Marcher, courir, rebondir

- On **marche** par défaut (2,1) ; on **court** en maintenant le bouton de course (3,0, la vitesse d'avant la version 1.4). Les IA courent toujours.
- Sauter contre un mur fait **rebondir** ; réglage « Rebonds au mur » (écran Partie, ou menu Pause) : **une fois** (par défaut : un rebond par mur, jusqu'à toucher le sol ou le mur d'en face) ou **à l'infini** (on grimpe un mur en rebondissant sans fin, et les bords de l'écran comptent aussi comme des murs, sans sortir de l'image par le haut).
- Réglage « Collision entre personnages » (écran Partie, ou menu Pause) : **non** par défaut ; avec **oui**, on bute contre les autres coureurs et on peut se poser sur leur tête.

### Vestiaire et deux manettes

- Au vestiaire, chaque joueur humain **valide** son choix ; on peut le **reprendre** (bouton B du joueur, clic sur son nom, ou « Annuler mon choix ») tant que tous n'ont pas validé. Quand tout le monde est prêt, on entre dans l'arbre.
- Tous les menus (titre, Partie, vestiaire, résultats) se pilotent avec **n'importe laquelle** des manettes branchées, chacune avec ses propres répétitions ; en partie, la manette 1 est J1 et la manette 2 est J2, comme réglé dans l'écran Partie.
- L'introduction (signatures) ne se joue qu'au lancement du jeu ; touche, clic ou bouton de manette la passent.

## Les IA

Trois niveaux : facile (hésite, pose au hasard), normal (évite les pièges fixes, bâtit là où cela aide), difficile (chronomètre aussi les flèches et les boulets, vérifie que ses propres pièges lui laissent un passage). Elles cherchent leur chemin en rejouant la vraie physique du jeu.

## Technique

Du JavaScript sans dépendance, un canevas 960 x 540 en pas fixe de 60 images par seconde, aucun fichier de son (sons synthétisés). Fonctionne hors ligne (PWA). Le moteur, les niveaux et l'IA sont des modules sans navigateur, testables sous Node :

```sh
node outils/simuler.js            # contrôles des niveaux et parties simulées entre IA (--collide, --wall-inf pour les règles)
node outils/physique.js           # marche, course, rebonds au mur, collisions
node outils/controle.mjs          # navigateur invisible et muet (Playwright) : écrans, manettes, vestiaire, réglages, introduction
node outils/tactile_controle.mjs . cursus <dossier>   # téléphone vertical et horizontal, tablette, manette
node outils/captures.mjs <dossier>
```

Pas de Tailwind ici : l'interface est dessinée dans le canevas, la page ne porte que quelques lignes de CSS.

## Limites (version 1.4)

- Commandes tactiles : croix glissante et boutons SAUT, TOURNER et COURIR, en vertical comme en horizontal ; essayées en navigateur simulé seulement, pas sur un vrai téléphone.
- Pas de jeu à distance : tout se passe sur un écran.
- Essayé en navigateur simulé et en simulation d'IA, pas sur appareil réel ni à la manette physique.

## Licence

MIT, voir [LICENSE](LICENSE).
