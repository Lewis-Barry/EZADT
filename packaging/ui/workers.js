import { $ } from './dom.js'

function startWorker(selector){
  const url=URL.createObjectURL(new Blob([$(selector).textContent],{type:'text/javascript'}))
  try{return new Worker(url)}finally{URL.revokeObjectURL(url)}
}
function packagingWorker(){return startWorker('#deploymentWorker')}

export { startWorker, packagingWorker }
