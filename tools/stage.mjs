import { explainClause } from '../src/index.js';
const S = [
  ['ensures', 'decodes', 'twin.decode (take result out.new) ≡ Some data.now', 'zlib · compress'],
  ['requires', null, 'index < length self.now', 'Vec · at'],
  ['ensures', null, 'Prints result (twin.interpret expr)', 'verified compiler · compile'],
  ['ensures', 'if_empty', 'result ≡ None → (self.old ≡ []) × (self.new ≡ [])', 'Vec · pop'],
  ['ensures', null, 'result ≡ Some data.now', 'zlib · round_trip'],
];
console.log(JSON.stringify(S.map(([k,l,s,f]) => ({kind:k,label:l,src:s,from:f,say:explainClause(k,s,l)[0].text}))));
