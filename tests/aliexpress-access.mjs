import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
const source = readFileSync(new URL('../lib/aliexpress-access.ts', import.meta.url), 'utf8');
const { checkAccess } = await import('data:text/javascript,' + encodeURIComponent(stripTypeScriptTypes(source)));
import test from 'node:test';
for (const [status,path,html,expected] of [
  [200,'/item/123456.html','<title>Dress</title>',0],
  [403,'','',403], [401,'','',403], [429,'','',429],
  [302,'/_____tmd_____/punish','',403],
  [200,'','<title>Security Verification</title>',403],
  [200,'','<div id="J_MIDDLEWARE_FRAME_WIDGET">',403],
  [200,'','<script src="captcha.js"></script>',0],
]) {
  test(String(status)+' '+path+' '+html,()=>{
    const run=()=>checkAccess(status,path,html);
    if(expected) assert.throws(run,{status:expected});
    else assert.doesNotThrow(run);
  });
}
