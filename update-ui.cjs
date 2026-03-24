const fs = require('fs');
let content = fs.readFileSync('src/App.tsx', 'utf8');

// Colors
content = content.replace(/bg-\[\#0A0A0A\]/g, 'bg-brand-dark');
content = content.replace(/bg-\[\#1A1A1A\]/g, 'bg-brand-surface');
content = content.replace(/bg-\[\#0F0F0F\]/g, 'bg-black/40');
content = content.replace(/text-\[\#FF3B30\]/g, 'text-brand-red');
content = content.replace(/bg-\[\#FF3B30\]/g, 'bg-brand-red');
content = content.replace(/border-\[\#FF3B30\]/g, 'border-brand-red');
content = content.replace(/accent-\[\#FF3B30\]/g, 'accent-brand-red');

// Typography
content = content.replace(/font-black uppercase tracking-tighter italic/g, 'font-serif text-3xl font-light tracking-wide');
content = content.replace(/font-black uppercase tracking-widest/g, 'font-serif tracking-widest text-sm uppercase');
content = content.replace(/font-black/g, 'font-semibold');

// Shapes
content = content.replace(/rounded-3xl/g, 'rounded-2xl');

fs.writeFileSync('src/App.tsx', content);
console.log('UI updated successfully');
