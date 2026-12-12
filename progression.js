export const MAX_BREAKTHROUGHS = 5;
export function breakthroughCount(state, name) {
  return state.breakthroughs?.[name] || 0;
}
export function tokenCount(state, name) {
  return Math.max(0, (state.collection[name] || 0) - 1 - breakthroughCount(state, name) - (state.exchangedTokens?.[name] || 0));
}
export function tokenReward(stars) {
  return stars <= 3 ? {currency:'ordinary', amount:stars === 3 ? 5 : 1} : {currency:'advanced', amount:({4:1,5:5,6:10})[stars]};
}
export function breakthrough(state, name) {
  if (!state.collection[name]) throw new Error('尚未获得该角色');
  const count = breakthroughCount(state, name);
  if (count >= MAX_BREAKTHROUGHS) throw new Error('该角色已满突破');
  if (tokenCount(state, name) < 1) throw new Error('角色信物不足');
  state.breakthroughs ??= {};
  state.breakthroughs[name] = count + 1;
}
export function exchangeTokens(state, item, quantity = 1) {
  if (breakthroughCount(state, item.name) !== MAX_BREAKTHROUGHS) throw new Error('角色满突破后才可兑换信物');
  if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > tokenCount(state, item.name)) throw new Error('可兑换信物不足');
  const reward = tokenReward(item.stars);
  if (!reward.amount) throw new Error('角色星级无效');
  state.exchangedTokens ??= {};
  state.exchangedTokens[item.name] = (state.exchangedTokens[item.name] || 0) + quantity;
  state[reward.currency] += reward.amount * quantity;
  return {...reward, amount:reward.amount * quantity};
}
export function tokenExchangePlan(state, operators) {
  return operators.filter(item => breakthroughCount(state,item.name) === MAX_BREAKTHROUGHS && tokenCount(state,item.name)>0).map(item => {
    const quantity = tokenCount(state,item.name);
    const reward = tokenReward(item.stars);
    return {name:item.name, stars:item.stars, quantity, currency:reward.currency, amount:reward.amount*quantity};
  });
}
export function exchangeAllTokens(state, operators, expectedPlan) {
  const plan = tokenExchangePlan(state,operators);
  if (!plan.length) throw new Error('暂无可兑换的信物');
  if (JSON.stringify(plan) !== JSON.stringify(expectedPlan)) throw new Error('信物数量已变化，请重新查看兑换明细');
  const totals = {ordinary:0,advanced:0};
  for (const entry of plan) {
    const item = operators.find(item=>item.name===entry.name);
    const reward = exchangeTokens(state,item,entry.quantity);
    totals[reward.currency] += reward.amount;
  }
  return totals;
}
