// Deterministic offline upstream used only by the isolated cold-start subprocess.
const original=globalThis.fetch;
globalThis.fetch=async(input,options)=>{
  const url=String(input);
  if(/^http:\/\/127\.0\.0\.1/.test(url))return original(input,options);
  if(url==='https://www.smogon.com/stats/')return new Response(Array.from({length:12},(_,i)=>`<a href="2026-${String(12-i).padStart(2,'0')}/">month</a>`).join(''));
  if(/\/chaos\/$/.test(url))return new Response('<a href="gen9championsou-1630.json">a</a><a href="gen9ou-1630.json">b</a>');
  if(url.startsWith('https://www.smogon.com/stats/')&&url.endsWith('.json')) {
    const format=url.match(/\/([a-z0-9]+)-1630\.json$/)[1];
    return Response.json({info:{metagame:format,cutoff:1630,'number of battles':100},data:{Gholdengo:{usage:.5,'Raw count':20,Abilities:{goodasgold:20},Moves:{makeitrain:20},Items:{choicescarf:20}}}});
  }
  if(url==='https://graphql.pokeapi.co/v1beta2')return Response.json({data:{moveflavortext:[],itemflavortext:[],abilityflavortext:[],abilityeffecttext:[],move:[]}});
  if(url==='https://play.pokemonshowdown.com/data/moves.json')return Response.json({});
  if(url.includes('SyaOtiLan'))return new Response('// @license MIT\n// @author AL、WyAK\n'+Array.from({length:1100},(_,i)=>`"test${i}": "翻译${i}",`).join('\n'));
  if(url.startsWith('https://raw.githubusercontent.com/'))return new Response('');
  throw Error('Unexpected network in cold-start test: '+url);
};
