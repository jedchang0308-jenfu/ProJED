import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve, join } from 'node:path';

const archive = resolve('vendor/jenfu-local-data-service-1.0.1.tgz');
const expected = '527f48b9c89d409579a0886557b91f0d5054513c30d712e138a5076408635854';
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
if (sha256(readFileSync(archive)) !== expected) throw Error('Local data-service artifact checksum mismatch.');
if (!process.env.npm_execpath) throw Error('Run through npm run local:data-service:install.');
const prefix = resolve('output/local-host/tools');
mkdirSync(prefix,{recursive:true});
execFileSync(process.execPath,[process.env.npm_execpath,'install','--prefix',prefix,'--package-lock=false',
  '--ignore-scripts','--offline','--no-audit','--no-fund',archive],{windowsHide:true,stdio:'inherit',timeout:60000});
const installed = join(prefix,'node_modules/@jenfu/local-data-service');
const files = ['package.json','README.md','cli.mjs','cluster.mjs','dev-local-process-ownership.mjs','index.mjs','lock.mjs'];
const hashes = {};
for (const file of files) {
  const source = execFileSync('tar',['-xOf',archive,'package/'+file],{windowsHide:true});
  const digest = sha256(readFileSync(join(installed,file)));
  if (sha256(source) !== digest) throw Error('Installed local data-service file differs from artifact '+file);
  hashes[file] = digest;
}
const metadata = JSON.parse(readFileSync(join(installed,'package.json'),'utf8'));
if (metadata.name !== '@jenfu/local-data-service' || metadata.version !== '1.0.1') throw Error('Wrong local data-service version.');
writeFileSync('output/local-host/data-service-install.json',JSON.stringify({
  status:'PASS',version:metadata.version,archiveSha256:expected,installed,hashes,
},null,2));
console.log(JSON.stringify({status:'PASS',version:metadata.version,cli:join(installed,'cli.mjs'),archiveSha256:expected}));
