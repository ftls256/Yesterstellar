import {drawCost} from './economy.js';
import {activePool} from './gacha.js';

export function recruitmentCostLabel(cost) {
  const parts=[cost.tickets ? `${cost.tickets}寻访凭证` : '', cost.jade ? `${cost.jade}合成玉` : ''].filter(Boolean);
  return parts.length ? parts.join('、') : '可用材料不足';
}

// Quoting never spends materials. Only the explicit confirmation callback draws.
export class RecruitmentConfirmation {
  constructor({getState,onConfirm,onError}) {
    Object.assign(this,{getState,onConfirm,onError});
    this.pending=null;
    this.dialog=document.createElement('dialog');
    this.dialog.id='draw-confirm-dialog';
    this.dialog.setAttribute('aria-labelledby','draw-confirm-title');
    this.dialog.setAttribute('aria-describedby','draw-confirm-question draw-confirm-status');
    this.dialog.innerHTML=`<form method="dialog" class="draw-confirm-panel">
      <h2 id="draw-confirm-title">确认寻访</h2>
      <p id="draw-confirm-question"></p>
      <p id="draw-confirm-status" role="status" aria-live="polite"></p>
      <div class="draw-confirm-actions"><button type="button" id="draw-confirm-cancel">取消</button><button type="submit" id="draw-confirm-accept">确认寻访</button></div>
    </form>`;
    document.body.append(this.dialog);
    this.question=this.dialog.querySelector('#draw-confirm-question');
    this.status=this.dialog.querySelector('#draw-confirm-status');
    this.accept=this.dialog.querySelector('#draw-confirm-accept');
    this.dialog.querySelector('#draw-confirm-cancel').addEventListener('click',()=>this.dialog.close());
    this.dialog.addEventListener('close',()=>{this.pending=null;});
    this.dialog.querySelector('form').addEventListener('submit',event=>{
      event.preventDefault();
      if(!this.pending || this.accept.disabled)return;
      try {
        const next=this.quote(this.pending.count);
        if(next.signature!==this.pending.signature) {
          this.showQuote(next,'材料或卡池已变化，请核对后再次确认。');
          return;
        }
        if(!next.affordable){this.showQuote(next);return;}
        this.accept.disabled=true;
        const count=next.count;
        this.pending=null;
        this.dialog.close();
        this.onConfirm(count);
      } catch(error) {this.onError?.(error.message);}
    });
    // Clicking outside the panel is cancellation, never implicit consent.
    this.dialog.addEventListener('click',event=>{
      if(event.target!==this.dialog)return;
      const rect=this.dialog.getBoundingClientRect();
      if(event.clientX<rect.left || event.clientX>rect.right || event.clientY<rect.top || event.clientY>rect.bottom)this.dialog.close();
    });
  }
  quote(count) {
    const state=this.getState(),cost=drawCost(state,count),pool=activePool(state);
    return {count,cost,affordable:state.jade>=cost.jade,
      shortfall:Math.max(0,cost.jade-state.jade),signature:JSON.stringify([pool.id,count,cost.tickets,cost.jade])};
  }
  showQuote(quote,notice='') {
    this.pending=quote;
    this.question.textContent=`是否消耗${recruitmentCostLabel(quote.cost)}进行${quote.count}次寻访？`;
    this.status.textContent=quote.affordable?notice:`材料不足，还需${quote.shortfall}合成玉。`;
    this.accept.disabled=!quote.affordable;
  }
  request(count) {
    if(this.dialog.open)return;
    this.showQuote(this.quote(count));
    this.dialog.showModal();
    // Cancel gets initial focus, preventing a repeated Enter from spending.
    this.dialog.querySelector('#draw-confirm-cancel').focus({preventScroll:true});
  }
}
