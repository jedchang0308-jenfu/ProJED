import {URL} from 'node:url';
import process from 'node:process';
import {startLocalKernel} from '../../../scripts/local-host/kernel-process.ts';
// Use the native owner's process-disconnect handler installed by startLocalKernel.
// No fixture-only exit: native shutdown must finish before this owner can exit.
const kernel=await startLocalKernel({
 KERNEL_FIXTURE_RECORD:process.env.KERNEL_FIXTURE_RECORD,
 KERNEL_FIXTURE_MARKER:process.env.KERNEL_FIXTURE_MARKER,
},'http://localhost:31000',undefined,new URL('./kernel-fixture.mjs',import.meta.url));
process.send({type:'owner-ready',childPid:kernel.pid,address:kernel.address});
