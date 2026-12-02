'use strict';
const {Pool}=require('pg');

function createStore(connectionString=process.env.DATABASE_URL){
  if(!connectionString)throw new Error('DATABASE_URL is required for persistent storage');
  const pool=new Pool({connectionString,max:5,idleTimeoutMillis:30000,connectionTimeoutMillis:10000});
  let writes=Promise.resolve();
  async function init(){
    await pool.query(`CREATE TABLE IF NOT EXISTS jb_rpe_state (
      id SMALLINT PRIMARY KEY CHECK (id=1),
      payload JSONB NOT NULL,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )`);
    return true;
  }
  async function load(){
    const {rows}=await pool.query('SELECT payload FROM jb_rpe_state WHERE id=1');
    return rows[0]?.payload||{agents:[],events:[],jobs:[]};
  }
  function save(snapshot){
    const payload=JSON.stringify(snapshot);
    writes=writes.then(()=>pool.query(
      'INSERT INTO jb_rpe_state (id,payload,updated_at) VALUES (1,$1::jsonb,NOW()) ON CONFLICT (id) DO UPDATE SET payload=EXCLUDED.payload,updated_at=NOW()',
      [payload]
    )).catch(error=>{const wrapped=new Error('PostgreSQL persistence failed: '+error.message);wrapped.code='DB_STORAGE_ERROR';throw wrapped});
    return writes;
  }
  async function close(){await writes;await pool.end()}
  return {init,load,save,close};
}
module.exports={createStore};
