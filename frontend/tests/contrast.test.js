import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';
function luminance(hex){let value=hex.replace('#','');if(value.length===3)value=[...value].map(c=>c+c).join('');const rgb=value.match(/.{2}/g).map(v=>parseInt(v,16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);return .2126*rgb[0]+.7152*rgb[1]+.0722*rgb[2];}
function ratio(a,b){return(Math.max(luminance(a),luminance(b))+.05)/(Math.min(luminance(a),luminance(b))+.05);}
const css=fs.readFileSync(new URL('../src/styles/tokens.css',import.meta.url),'utf8');
const declarations=block=>Object.fromEntries([...block.matchAll(/--([\w-]+):\s*([^;}]+)/g)].map(m=>[m[1],m[2].trim()]));
// Effective values per theme, with var() aliases followed down to the palette colour.
function theme(name){
  const light=declarations(css.match(/:root\s*\{([^}]+)/)[1]);
  const raw=name==='dark'?{...light,...declarations(css.match(/\[data-theme=dark\]\s*\{([^}]+)/)[1])}:light;
  const resolve=value=>{const alias=value?.match(/^var\(--([\w-]+)\)$/);return alias?resolve(raw[alias[1]]):value;};
  return Object.fromEntries(Object.entries(raw).map(([key,value])=>[key,resolve(value)]));
}
test('primary and secondary text design tokens satisfy AA contrast in both themes',()=>{
  for(const tokens of [theme('light'),theme('dark')])
    for(const text of ['text','muted'])for(const background of ['panel','bg'])assert.ok(ratio(tokens[text],tokens[background])>=4.5,`${text} on ${background} must meet 4.5:1`);
});

test('theme palette keeps status and action colours readable in both themes',()=>{
  const light=theme('light'),dark=theme('dark');
  assert.equal(light.royal,'#2563eb');assert.equal(light.navy,'#0b1930');assert.equal(light.bg,'#f5f7fb');assert.equal(dark.bg,'#0b1220');
  for(const t of [light,dark]){
    for(const text of ['text','muted','success','danger','warning','royal'])for(const background of ['panel','bg'])assert.ok(ratio(t[text],t[background])>=4.5,`${text} ${t[text]} on ${background} ${t[background]}`);
    for(const tone of ['success','danger'])assert.ok(ratio(t[tone],t[tone+'-100'])>=4.5,`${tone} badge`);
  }
  for(const primary of ['#2563eb','#1d4ed8'])assert.ok(ratio('#ffffff',primary)>=4.5,'white on primary');
});
