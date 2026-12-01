import { getBildirim, tl, favok } from '../lib/kap.mjs';
const b = await getBildirim(process.argv[2]);
console.log(b.nitelik, b.paraBirimi, b.donemSonu, b.ekler.slice(0,2));
for (const k of ['TA','CA','CL','TL','EQ','EQT','CASH','REV']) console.log(k, tl(b,k), tl(b,k,'onceki'));
console.log('favok', favok(b), favok(b,'onceki'));
