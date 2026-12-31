// B08-06b: audit effective DB privileges (including inherited grants and columns),
// not simply the spelling of migration SQL. Run only on a disposable arama_test.
import assert from 'node:assert/strict'

const command='text, bytea, uuid, jsonb, uuid'
const self='text, bytea, jsonb, uuid'
const identity=[
 'b603_auth(text, jsonb, uuid)','b603_identity('+self+')','b603b_identity('+self+')',
 'b603c_identity('+self+')','b603d_web(text, bytea, bytea, uuid)',
 'b613_recover_self(bytea, jsonb)','b618_identity('+self+')',
]
const tenant=[
 'b605_grant','b610_dispatch','b611_discovery','b612_checkout','b614_discovery',
 'b615_discovery','b616_access','b617_lifecycle','b618_scoped',
].map(name=>name+'('+command+')').concat('b613_recover_scoped(bytea, uuid, jsonb)')
const worker=['b610_worker_claim(uuid, integer)','b610_worker_execute(uuid, uuid, uuid)','b610_worker_expire(integer)']
const runtime=[
 ['arama_identity_runtime','arama_api_identity',identity],
 ['arama_tenant_runtime','arama_api_tenant',tenant],
 ['arama_worker_runtime','arama_worker',worker],
 ['arama_probe',null,[]],
]

export async function auditRuntimeCatalog(db,{runtimeLogins=false}={}){
 const {rows:[database]}=await db.query('SELECT current_database() db')
 assert.equal(database.db,'arama_test','Only a disposable test database may be audited')
 const roleRows=(await db.query(`SELECT rolname,rolcanlogin,rolsuper,rolcreaterole,rolcreatedb,rolreplication,rolbypassrls
  FROM pg_roles WHERE rolname LIKE 'arama\\_%' ESCAPE '\\' ORDER BY rolname`)).rows
 for(const role of runtime.map(r=>r[0]).concat(runtime.flatMap(r=>r[1]?[r[1]]:[]),['arama_migration_owner','arama_policy_owner','arama_iam_owner','arama_migrator'])){
   const r=roleRows.find(r=>r.rolname===role);assert(r,'Missing '+role)
   assert(!r.rolsuper&&!r.rolcreaterole&&!r.rolcreatedb&&!r.rolreplication&&!r.rolbypassrls,'Privileged role '+role)
   if(role.endsWith('_owner')||runtime.some(r=>r[1]===role))assert(!r.rolcanlogin,'Owner/group login '+role)
   if(role.endsWith('_runtime'))assert.equal(r.rolcanlogin,runtimeLogins,'Unexpected login state '+role)
 }
 const definer=(await db.query(`SELECT p.proname,pg_get_userbyid(p.proowner) owner,p.proconfig
   FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
   WHERE n.nspname='arama' AND p.prosecdef`)).rows
 assert(definer.length>0)
 for(const r of definer){
   assert(['arama_iam_owner','arama_policy_owner','arama_migration_owner'].includes(r.owner),'Unexpected definer owner '+r.proname)
   assert(r.proconfig?.includes('search_path=pg_catalog'),'Definer path not pinned '+r.proname)
 }
 const {rows:rls}=await db.query(`SELECT c.relname, c.relrowsecurity, c.relforcerowsecurity, pg_get_userbyid(c.relowner) owner
  FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
  WHERE n.nspname='arama' AND c.relkind IN ('r','p')`)
 assert(rls.length>=91)
 for(const r of rls)assert(r.relrowsecurity&&r.relforcerowsecurity&&r.owner==='arama_migration_owner','Invalid RLS/owner '+r.relname)
 for(const [role,group,functions] of runtime){
   // Application roles must never gain owner SET ROLE or membership via a chain.
   const membership=(await db.query(`SELECT rolname,pg_has_role($1,oid,'SET') AS can_set
     FROM pg_roles WHERE rolname<>$1 AND pg_has_role($1,oid,'MEMBER') ORDER BY rolname`,[role])).rows
   assert.deepEqual(membership,group?[{rolname:group,can_set:false}]:[],'Role memberships '+role)
   const databaseGrant=(await db.query("SELECT has_database_privilege($1,current_database(),'CONNECT') AS connect, has_database_privilege($1,current_database(),'CREATE,TEMPORARY') AS elevate",[role])).rows[0]
   assert.deepEqual(databaseGrant,{connect:true,elevate:false},'Database privileges '+role)
   const {rows:schemas}=await db.query(`SELECT nspname,has_schema_privilege($1,oid,'USAGE') usage,
     has_schema_privilege($1,oid,'CREATE') can_create
     FROM pg_namespace WHERE nspname IN ('arama','arama_meta','arama_ext','public') ORDER BY nspname`,[role])
   assert.deepEqual(schemas.filter(s=>s.usage).map(s=>s.nspname),group?['arama']:['arama_meta'],'Schema usage '+role)
   assert.deepEqual(schemas.filter(s=>s.can_create),[],'Schema creation '+role)
   const relations=(await db.query(`SELECT n.nspname||'.'||c.relname name,
      has_table_privilege($1,c.oid,'SELECT') AS sel,
      has_any_column_privilege($1,c.oid,'SELECT,INSERT,UPDATE,REFERENCES') AS col,
      has_table_privilege($1,c.oid,'INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN') AS write,
      has_table_privilege($1,c.oid,'SELECT WITH GRANT OPTION') AS grantable
     FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
     WHERE n.nspname IN ('arama','arama_meta') AND c.relkind IN ('r','p','v','m','f')
     ORDER BY name`,[role])).rows
   const visible=relations.filter(r=>r.sel||r.col||r.write||r.grantable)
   assert.deepEqual(visible,group?[]:[{name:'arama_meta.schema_health',sel:true,col:true,write:false,grantable:false}],'Effective table/column privileges '+role)
   const sequences=(await db.query(`SELECT n.nspname||'.'||c.relname name FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
     WHERE n.nspname IN ('arama','arama_meta') AND CASE WHEN c.relkind='S' THEN has_sequence_privilege($1,c.oid,'USAGE,SELECT,UPDATE') ELSE false END`,[role])).rows
   assert.deepEqual(sequences,[],'Sequence privileges '+role)
   const executable=(await db.query(`SELECT p.proname||'('||oidvectortypes(p.proargtypes)||')' signature,
      p.prosecdef AS definer,has_function_privilege($1,p.oid,'EXECUTE WITH GRANT OPTION') grantable
     FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
     WHERE n.nspname IN ('arama','arama_meta') AND has_function_privilege($1,p.oid,'EXECUTE')
     ORDER BY signature`,[role])).rows
   assert.deepEqual(executable.map(x=>x.signature),[...functions].sort(),'Effective RPC allowlist '+role)
   assert(executable.every(x=>x.definer&&!x.grantable),'Non-definer or grantable RPC '+role)
 }
 // PUBLIC must not have function execution, even if schema USAGE is denied today.
 const publicFunctions=(await db.query(`SELECT p.proname FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace,
   LATERAL aclexplode(COALESCE(p.proacl,acldefault('f',p.proowner))) a
   WHERE n.nspname IN ('arama','arama_meta') AND a.grantee=0 AND a.privilege_type='EXECUTE'`)).rows
 assert.deepEqual(publicFunctions,[],'PUBLIC executable application routines')
 return {tables:rls.length,definers:definer.length,roles:runtime.length,rpcs:runtime.reduce((n,r)=>n+r[2].length,0)}
}
