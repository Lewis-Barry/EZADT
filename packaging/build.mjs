import {mkdirSync,writeFileSync} from 'node:fs';
import {buildWizard} from './bundle.mjs';

const docs=new URL('../docs/',import.meta.url);
const wizard=await buildWizard();
mkdirSync(docs,{recursive:true});
writeFileSync(new URL('index.html',docs),wizard);
writeFileSync(new URL('.nojekyll',docs),'');
