import { python } from './run-python.mjs';
import {spawn} from 'node:child_process';
import {setTimeout as delay} from 'node:timers/promises';
import {createConnection} from 'node:net';
import {open,readFile,unlink} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';

const root=fileURLToPath(new URL('../',import.meta.url));
const backendPort=Number(process.env.DASH_BACKEND_PORT || '3300');
const mode=process.argv[2]==='start'?'start':'dev';
const hosted = mode === 'start' && (process.env.RENDER === 'true' || process.env.DASH_CONTAINER === '1');
const frontendHost = hosted ? '0.0.0.0' : '127.0.0.1';
const frontendPort = Number(hosted ? process.env.PORT || '10000' : '3000');
let backend, child;

function exitOf(process) {
  return new Promise((resolve,reject)=>{
    process.once('error',reject);
    process.once('exit',code=>resolve(code ?? 0));
  });
}
const lock=path.join(root,'.dash-dev.lock');
const token=JSON.stringify({pid:process.pid,started:Date.now()});
function reachable(host,port){return new Promise(resolve=>{const socket=createConnection({host,port});const finish=value=>{socket.destroy();resolve(value);};socket.setTimeout(500);socket.once('connect',()=>finish(true));socket.once('error',()=>finish(false));socket.once('timeout',()=>finish(false));});}
async function acquire(){
  for(let attempt=0;attempt<2;attempt++){
    try{const file=await open(lock,'wx');await file.writeFile(token);await file.close();return;}
    catch(error){
      if(error.code!=='EEXIST')throw error;
      let previous;
      try{previous=JSON.parse(await readFile(lock,'utf8'));}catch{throw new Error('Dash startup is already in progress. Retry in a moment.');}
      try{process.kill(previous.pid,0);}catch(error){if(error.code==='ESRCH'){await unlink(lock);continue;}}
      throw new Error('Dash is already running. Open http://localhost:3000 instead of starting another server.');
    }
  }
  throw new Error('Could not acquire the Dash startup lock.');
}
let owned=false;
try{
  await acquire();owned=true;
  if (!Number.isInteger(frontendPort) || frontendPort < 1 || frontendPort > 65535) {
    throw new Error('Choose a valid Dash frontend port.');
  }
  if ((await Promise.all([reachable('127.0.0.1', frontendPort), reachable('::1', frontendPort)])).some(Boolean)) {
    throw new Error('The Dash frontend port is already in use.');
  }
  if(!Number.isInteger(backendPort)||backendPort<1||backendPort>65535||backendPort===frontendPort)throw new Error('Choose a valid Python backend port.');
  if(await reachable('127.0.0.1',backendPort))throw new Error(`Dash backend port ${backendPort} is already in use.`);
  const env={...process.env,DASH_BACKEND_PORT:String(backendPort),DASH_NODE_EXECUTABLE:process.execPath};
  backend=spawn(python,[path.join(root,'../backend/main.py'),'--port',String(backendPort)],{cwd:root,env,stdio:'inherit',windowsHide:true});
  const backendExit=exitOf(backend);
  const stop=()=>{child?.kill();backend?.kill();};
  process.on('SIGINT',stop);process.on('SIGTERM',stop);
  const waitForBackend=async()=>{
    for(const deadline=Date.now()+30000;Date.now()<deadline;){
      const response=await fetch(`http://127.0.0.1:${backendPort}/health`,{signal:AbortSignal.timeout(500)}).catch(()=>null);
      if(response?.ok&&(await response.json()).backend==='python')return;
      await delay(150);
    }
    throw new Error('The Python backend did not become ready. Check the database connection and backend logs.');
  };
  await Promise.race([waitForBackend(),backendExit.then(()=>{throw new Error('The Python backend stopped during startup.');})]);
  child=spawn(process.execPath,[path.join(root,'node_modules/next/dist/bin/next'),mode,'--hostname',frontendHost,'--port',String(frontendPort)],{cwd:root,env,stdio:'inherit',windowsHide:true});
  const code=await Promise.race([exitOf(child),backendExit.then(()=>1)]);
  process.exitCode=code;
}catch(error){console.error(error.message);process.exitCode=1;}
finally{child?.kill();backend?.kill();if(owned&&await readFile(lock,'utf8').catch(()=>null)===token)await unlink(lock);}
