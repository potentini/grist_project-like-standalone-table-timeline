# Table / Timeline pour Grist

Widget autonome de planification issu de [grist_project-like](https://github.com/potentini/grist_project-like). Il affiche les mêmes données en tableau, en timeline ou dans une vue combinée. Il fonctionne dès qu’une table est configurée et peut afficher jusqu’à trois niveaux.

## Installation dans Grist

Pour publier le widget, activez **Settings → Pages → Deploy from a branch** dans le dépôt GitHub et sélectionnez **main** et **/(root)**.

1. Ajoutez un **Widget personnalisé** dans votre document Grist et sélectionnez une table comme source de la vue. Pour piloter le contenu depuis cette vue, choisissez la table du niveau 1.
2. Saisissez l’URL `https://potentini.github.io/grist_project-like-standalone-table-timeline/` et accordez l’accès **Complet**. Le widget utilise cet accès pour lire les tables configurées. Le bouton **Édition** active les commandes de modification, selon vos droits dans Grist.
3. Dans **Mapping**, choisissez la **Table source** et la colonne **Titre** du **Niveau 1**. Le tableau est utilisable avec ces deux réglages. Le mapping est enregistré dans les options Grist de ce widget.
4. Associez **Date début** et/ou **Date fin** à des colonnes Date ou Date et heure. Deux dates délimitent une barre. Une seule date place un jalon. Les éléments sans date restent visibles dans le tableau.

## Ajouter une hiérarchie

Ouvrez **Niveaux 2 et 3 (facultatifs)** dans **Mapping**. Pour chaque niveau ajouté, choisissez sa table, son titre et sa colonne **Parent**. Une **Référence** pointe vers la table du niveau précédent. Une **Liste de références** permet d’afficher le même élément sous plusieurs parents. Le niveau 3 s’appuie sur le niveau 2.

Vous pouvez aussi associer les colonnes de statut, de responsable et d’avancement, et ajouter vos propres colonnes au tableau. Le statut détermine par défaut la couleur de la timeline. Le menu **Affichage** permet de choisir un autre critère ou de réafficher les éléments terminés et annulés.

Les références simples et multiples utilisent les colonnes d’affichage de Grist. Cliquez sur l’en-tête d’un champ ajouté pour trier les éléments d’un même parent ou du même niveau racine. Un deuxième clic inverse le tri et un troisième rétablit l’ordre précédent.

Le widget applique les filtres de la vue Grist sur sa table source. Avec **Ordre Grist**, il reprend aussi son tri pour cette table, en conservant la hiérarchie. Dans **Affichage**, le bouton **Palette suivante** alterne quatre palettes adaptées au daltonisme. La palette Okabe–Ito reprend les couleurs définies dans la table des statuts lorsqu’elles sont disponibles.

Sur écran large, la vue combinée aligne le tableau et la timeline côte à côte. Sur écran étroit, elle les empile et laisse les modes **Table** et **Timeline** disponibles séparément. Sur un écran tactile, en mode **Édition**, touchez un élément planifié pour modifier ses données ou faites un appui long pour engager un déplacement ou un ajustement de dates.

## Test local

Avec Node.js, Playwright et Chromium installés, lancez `python3 -m http.server 8917 --bind 127.0.0.1`, puis `node tests/standalone.cjs`. Le test utilise une API Grist simulée et couvre des largeurs d’ordinateur, de tablette et de téléphone.
