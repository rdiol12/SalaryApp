// House outline with a 2x2 grid of app tiles as its window: "home of your apps".
module.exports = (color, tileColors) => `
  <path d="M512 214 L792 452 Q806 464 806 482 L806 762 Q806 810 758 810 L266 810 Q218 810 218 762 L218 482 Q218 464 232 452 Z"
        fill="none" stroke="${color}" stroke-width="64" stroke-linejoin="round" stroke-linecap="round"/>
  <rect x="402" y="512" width="100" height="100" rx="26" fill="${tileColors[0]}"/>
  <rect x="522" y="512" width="100" height="100" rx="26" fill="${tileColors[1]}"/>
  <rect x="402" y="632" width="100" height="100" rx="26" fill="${tileColors[2]}"/>
  <rect x="522" y="632" width="100" height="100" rx="26" fill="${tileColors[3]}"/>`;
