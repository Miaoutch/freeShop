# freeShop — Mods communautaires pour Claude Code

[Read in English](README.md)

**freeShop** est une collection libre et gratuite de mods pour [Claude Code](https://claude.com/claude-code). Elle propose des thèmes, des panneaux, des commandes commençant par une barre oblique, des lignes d’état et des hooks. Tout le monde peut installer un mod en deux commandes ou proposer le sien dans une pull request.

- **Libre et gratuit.** Chaque mod est sous licence MIT et son code source est dans ce dépôt.
- **Des permissions explicites.** La plupart des mods s’exécutent dans un bac à sable. Ceux qui accèdent à Internet, lancent des programmes ou appellent une IA sont marqués **Étendu** et doivent expliquer comment ils utilisent ces accès. Chaque mod passe des contrôles automatiques et une revue avant d’être intégré. [Politique de sécurité](SECURITY.md)
- **Créé par la communauté.** Tu peux publier ton premier mod en moins de 10 minutes. [Guide de contribution](CONTRIBUTING.md)

## Mod à la une — Side Panel

<a href="mods/side-panel"><img src="mods/side-panel/preview.png" alt="Side Panel affiche les jauges d’utilisation de Claude, ChatGPT et Gemini, ainsi qu’une fiche par agent auxiliaire" width="240" align="right"></a>

[**Side Panel**](mods/side-panel), créé par [cyril12E](https://github.com/cyril12E), garde un panneau ouvert à côté du chat dans l’application de bureau. Il affiche ta consommation Claude et la limite que tu risques d’atteindre en premier, le remplissage du contexte, le coût du chat et une fiche qui se met à jour pour chaque agent auxiliaire. Les jauges ChatGPT et Gemini sont facultatives.

```
/plugin install side-panel@freeshop
```

Tape `/side-panel` pour ouvrir le panneau. Ce mod est étendu. Ses options supplémentaires s’activent à ta demande. La [rubrique Permissions](mods/side-panel/README.md#permissions) détaille tous ses accès.

<br clear="right">

## Installation

Dans une session Claude Code en terminal, ajoute freeShop une fois, puis installe les mods qui t’intéressent par leur nom.

```
/plugin marketplace add Miaoutch/freeShop
/plugin install side-panel@freeshop
/plugin install sidebar-organizer@freeshop
/plugin install secret-shield@freeshop
/plugin install always-language@freeshop
```

Réponds `y` pour ajouter la source, puis choisis la portée de l’installation. Appuie sur Entrée pour garder `user` et charger le mod dans toutes tes sessions.

Depuis un shell, les deux commandes équivalentes sont `claude plugin marketplace add Miaoutch/freeShop` et `claude plugin install sidebar-organizer@freeshop`.

Dans l’application de bureau Claude, clique sur **+** à côté de la zone de saisie, puis sur **Plugins** et **Add marketplace**. Saisis `Miaoutch/freeShop` et ajoute le mod de ton choix.

Pour récupérer les nouveaux mods et les mises à jour, lance `/plugin marketplace update freeshop`.

## Galerie

| Mod | Fonction | Compatibilité | Permissions |
| --- | --- | --- | --- |
| [**side-panel**](mods/side-panel) `featured`<br><img src="mods/side-panel/preview.png" alt="Side Panel avec les jauges de Claude, ChatGPT et Gemini et les fiches des agents auxiliaires" width="200"> | Affiche à côté du chat l’utilisation de Claude, la limite à venir, le contexte, la consommation du chat et une fiche par agent auxiliaire. Les jauges ChatGPT et Gemini sont facultatives. Pour l’ouvrir, tape `/side-panel`. Par [cyril12E](https://github.com/cyril12E). | Application de bureau | Étendu |
| [**sidebar-organizer**](mods/sidebar-organizer) `beta`<br><img src="mods/sidebar-organizer/preview.png" alt="Panneau d’organisation des sessions regroupées par dossier" width="360"> | Permet de classer les sessions dans des dossiers de la barre latérale, d’y faire une recherche et d’archiver ou de supprimer d’anciennes sessions en lot. Pour l’ouvrir, tape `/organizer`. | Application de bureau | Bac à sable |
| [**secret-shield**](mods/secret-shield)<br><img src="mods/secret-shield/preview.png" alt="Secret Shield bloque une écriture qui contient un jeton GitHub" width="360"> | Empêche Claude d’écrire des clés d’API, des jetons et des clés privées dans les fichiers ou les commandes shell. Fonctionne sans configuration. | Terminal et application de bureau | Bac à sable |
| [**always-language**](mods/always-language)<br><img src="mods/always-language/preview.png" alt="Always Language répond en français à une question posée en anglais et conserve la commande git" width="360"> | Demande à Claude de répondre dans la langue que tu choisis, le français par défaut. Le code, les identifiants et les messages de commit sont conservés. Change de langue avec `/lang <language>`. | Terminal et application de bureau | Bac à sable |
| **Ton mod ici** | Un thème, un panneau, une commande, un son ou un panneau qui communique avec d’autres IA. [Ajoute-le en 10 minutes](CONTRIBUTING.md). | | |

Les mods en **bac à sable** modifient seulement Claude Code. Les mods **étendus** peuvent aussi accéder à Internet, lancer des programmes ou appeler une IA. Lis leur rubrique Permissions avant de les installer.

## Ajouter ton mod

1. Crée un fork de ce dépôt.
2. Copie `template/my-mod` dans `mods/<your-mod-name>` et adapte la copie. Tu peux demander à Claude Code de t’aider à créer un mod.
3. Ajoute `preview.png` (capture d’écran ou GIF) et un court README.
4. Répertorie le mod dans `.claude-plugin/marketplace.json` et ouvre une pull request.

La procédure complète, les conventions de nommage et la liste de vérification figurent dans **[CONTRIBUTING.md](CONTRIBUTING.md)**. Pour trouver une idée, consulte les [tickets pour débuter](https://github.com/Miaoutch/freeShop/issues?q=is%3Aissue+is%3Aopen+label%3A%22good+first+issue%22).

## Fonctionnement

freeShop est une source de plugins Claude Code. Le fichier `.claude-plugin/marketplace.json` répertorie les mods. Chacun a son propre dossier sous `mods/`, avec un manifeste `.claude-plugin/plugin.json` et son code. Claude Code lit le catalogue quand tu ajoutes freeShop et installe le mod depuis son dossier à ta demande.

```
freeShop/
├── .claude-plugin/marketplace.json   liste des mods
├── mods/
│   └── sidebar-organizer/            un dossier par mod
│       ├── .claude-plugin/plugin.json
│       ├── hooks/                    code du mod
│       ├── preview.png
│       └── README.md
├── template/my-mod/                  modèle pour créer un mod
└── scripts/validate.mjs              vérifications CI de chaque pull request
```

## Sécurité

Un mod exécute du code dans ta session Claude Code. Tout accès à Internet, lancement de programme ou appel à une IA doit être déclaré. Le fichier `plugin.json` liste les hôtes et le README explique les données envoyées, les programmes exécutés et les appels effectués. freeShop refuse les permissions cachées, le code obscurci, les fichiers binaires et les dépenses déclenchées à l’insu de l’utilisateur. Consulte la [politique de sécurité](SECURITY.md) pour connaître les règles complètes et signaler un problème en privé.

## Licence

[MIT](LICENSE). Chaque auteur publie son mod sous la même licence.

freeShop est un projet communautaire indépendant d’Anthropic et publié sans son aval.
