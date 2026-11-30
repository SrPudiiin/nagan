import { describe, it, expect } from 'vitest';

// Integration checks use a minted local test session, never a committed credential.
const url=process.env['PLAYER_TEST_URL'];
const key=process.env['PLAYER_TEST_KEY'];
const token=process.env['PLAYER_TEST_TOKEN'];
const enabled=Boolean(url&&key&&token);
async function request(path:string,method='GET',body?:unknown,authenticated=true){
  const headers:Record<string,string>={'apikey':key??'','Content-Type':'application/json','Prefer':'return=representation'};
  if(authenticated)headers['Authorization']=`Bearer ${token??''}`;
  return fetch(`${url}/rest/v1/${path}`,{method,headers,...(body?{body:JSON.stringify(body)}:{})});
}
describe.skipIf(!enabled)('Player backend permissions',()=>{
  it('ordinary players cannot create administrative character sheets',async()=>{
    const result=await request('player_records','POST',{kind:'character',name:'Rejected permission check',visibility:'public'});
    expect(result.status).toBe(403);
  });
  it('ordinary players cannot create hidden parties',async()=>{
    const result=await request('player_records','POST',{kind:'party',name:'Rejected hidden party',visibility:'hidden'});
    expect(result.status).toBe(403);
  });
  it('ordinary players cannot grant themselves administrator access',async()=>{
    const result=await request('user_roles','POST',{role:'admin',expires_at:'2099-01-01T00:00:00Z'});
    expect(result.status).toBe(403);
  });
  it('ordinary players cannot read hidden records',async()=>{
    const result=await request('player_records?visibility=eq.hidden&select=id');
    expect(result.status).toBe(200);
    expect(await result.json()).toEqual([]);
  });
  it('anonymous visitors cannot read RPG records',async()=>{
    const result=await request('player_records?select=id','GET',undefined,false);
    // Gateways may normalize inaccessible reads to an empty result rather than 403.
    if(result.status===200) expect(await result.json()).toEqual([]);
    else expect([401,403]).toContain(result.status);
  });
  it('revoked temporary sessions cannot authorize administration',async()=>{
    const result=await request('rpc/has_player_admin','POST',{});
    expect(result.status).toBe(200);
    expect(await result.json()).toBe(false);
  });
  it('players cannot write unvalidated sheets directly',async()=>{
    const result=await request('player_character_sheets','POST',{owner_id:process.env['PLAYER_TEST_USER_ID'],sheet:{},status:'active'});
    expect(result.status).toBe(403);
  });
  it('players cannot call the privileged sheet commit operation',async()=>{
    const result=await request('rpc/commit_nagan_sheet','POST',{_actor:process.env['PLAYER_TEST_USER_ID'],_sheet:{},_status:'active'});
    expect(result.status).toBe(403);
  });
  it('players cannot update another owners sheet directly',async()=>{
    const result=await request(`player_character_sheets?id=eq.${process.env['PLAYER_OTHER_SHEET_ID']}`,'PATCH',{status:'active'});
    // The hosted gateway may normalize a denied update to an empty readback.
    if(result.status===200)expect(await result.json()).toEqual([]);
    else expect(result.status).toBe(403);
  });
  it('players cannot read another owners draft',async()=>{
    const result=await request(`player_character_sheets?id=eq.${process.env['PLAYER_OTHER_SHEET_ID']}&select=id`);
    expect(result.status).toBe(200);
    expect(await result.json()).toEqual([]);
  });
});