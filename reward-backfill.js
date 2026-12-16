import { fullRoster, acquisitionReward } from './gacha.js';

const validAmount = value => Number.isSafeInteger(value) && value >= 0;
export function backfillRewards(state, now = Date.now()) {
  if(state.rewardBackfill?.version === 1)return state.rewardBackfill;
  const receipt={version:1,ordinary:0,advanced:0,reviewed:0,unrecorded:0,uncertain:0,time:now};
  const unique=new Map();
  for(const row of state.history){
    if(!Number.isSafeInteger(row.number)||row.number<1||row.number>state.total||!fullRoster.some(x=>x.name===row.name))continue;
    if(!unique.has(row.number))unique.set(row.number,row);
  }
  const records=[...unique.values()].sort((a,b)=>a.number-b.number);
  const hasExchanges=Object.values(state.poolProgress||{}).some(x=>x.exchanges>0);
  for(const item of fullRoster){
    const rows=records.filter(x=>x.name===item.name),count=state.collection[item.name]||0;
    if(rows.length>count){receipt.uncertain+=rows.length;continue;}
    for(let i=0;i<rows.length;i++){
      const row=rows[i];
      let ordinal;
      if(Number.isSafeInteger(row.acquisitionNumber)&&row.acquisitionNumber>0&&row.acquisitionNumber<=count)ordinal=row.acquisitionNumber;
      else if(row.isNew===true)ordinal=1;
      else if(!hasExchanges)ordinal=count-rows.length+i+1;
      else {
        ordinal=Math.max(row.isNew===false?2:1,i+1);receipt.uncertain++;
        // For a first-or-repeat ambiguity, low rarities may owe different currencies.
        if(ordinal===1 && item.stars<=4){receipt.reviewed++;continue;}
      }
      const expected=acquisitionReward(item.stars,ordinal);
      const paid=row.reward?.currency===expected.currency&&validAmount(row.reward.amount)?row.reward.amount:0;
      receipt[expected.currency]+=Math.max(0,expected.amount-paid);
      receipt.reviewed++;
    }
  }
  receipt.unrecorded=Math.max(0,state.total-records.length);
  state.ordinary+=receipt.ordinary;state.advanced+=receipt.advanced;
  state.rewardBackfill=receipt;
  return receipt;
}
