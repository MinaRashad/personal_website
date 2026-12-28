/* Who lives on the street. index.html draws it, and _editor uses it to show whose house changes.

   To add a neighbour, copy this line into the list and change it:
     { name: 'Their name', url: 'https://their.website', banner: 'https://their.website/banner.gif' },
   Without a banner, the sign shows the address of the website. My own drawings of banners are in banners/.

   The name decides what the house looks like. To choose some parts yourself, add for example
     look: { palette: 'mint', roof: 'castle' }
   The names of all parts are in house-parts.js, and _editor/index.html shows them. */

const myHouse = { name: 'Mina', url: '../index.html', banner: '../icons/planets/banner.gif', look: { palette: 'plum', top: 'observatory', roof: 'flat', squares: 4, floors: 2 } };

const neighbours = [
  { name: 'Yoyo', url: 'https://adiabatic.garden', banner: 'banners/adiabatic-garden.png', look: { palette: 'moss', wall: 'planks', roof: 'garden' } }
];

if (typeof module !== 'undefined') module.exports = { myHouse, neighbours };
