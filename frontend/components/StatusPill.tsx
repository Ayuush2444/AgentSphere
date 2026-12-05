import React from 'react';
const stateLabels: Record<string,string> = {
  QUEUED:'Queued',RUNNING:'Running',WAITING_FOR_APPROVAL:'Waiting for approval',COMPLETED:'Completed',
  FAILED:'Failed',CANCELLED:'Cancelled',TIMED_OUT:'Timed out',pending:'Pending',approved:'Approved',
  rejected:'Rejected',cancelled:'Cancelled'
};
export function StatusPill({state}:{state:string}) {
  return <span className={'pill '+state.toLowerCase()}>{stateLabels[state]??state}</span>;
}
