/* Monetary inputs are integer cents. Keep policy, interest and VAT fractions
   exact until display, including when finding the first profitable cent. */
const Quote = (() => {
  const S = 10000000n; // 1 equals 100%, five decimals of a percentage
  const presets = {
    none: [0n, 0n], direct: [20000n, 800n],
    bulk: [50000n, 100n], legacy: [50000n, 100n]
  };
  const platforms = { none: 0n, net: 10000n, gross: 20000n };
  const min = (a, b) => a < b ? a : b;
  const round = (n,d) => Number(((n < 0n ? -n : n) + d/2n) / d * (n < 0n ? -1n : 1n));
  function calculate(v) {
    const f = BigInt(v.cost), units = BigInt(v.qty), tax = BigInt(v.tax);
    const adjusted = (f-BigInt(v.bonus))*S - f*BigInt(v.policy + v.month + v.year);
    if (adjusted <= 0n) throw new Error('奖励和返利合计需低于采购单价');
    const [rate,cap] = presets[v.warehouse];
    const platform = platforms[v.platform];
    const den = S*S*(S+tax);
    const amount = value => round(value*units,den)/100;
    const fixed = {
      interest: adjusted * BigInt(v.days) * BigInt(v.interest) * (S+tax),
      freight: BigInt(v.freight)*den
    };
    const net = adjusted*S*(S+tax);
    function at(price) {
      const basis = v.warehouse === 'legacy' ? price : f;
      const fees = {
        service: min(basis*rate, cap*S)*S*(S+tax),
        platform: price*platform*S*(S+tax),
        interest: fixed.interest,
        labor: price*BigInt(v.labor)*S*(S+tax),
        vat: (price*S-adjusted)*tax*S,
        other: price*BigInt(v.other)*S*(S+tax),
        freight: fixed.freight
      };
      const total = Object.values(fees).reduce((a,b)=>a+b,0n);
      return {profit:price*den-net-total,fees,total};
    }
    // Profit minus a percentage of revenue is piecewise linear. When it can
    // reach zero, all qualifying positive prices form a single upper interval.
    function threshold(target) {
      const qualifies = p => at(p).profit >= p*BigInt(target)*S*(S+tax);
      let low = 0n, high = 999999999n;
      if (!qualifies(high)) return null;
      while (high-low>1n) {
        const mid=(low+high)/2n;
        if (qualifies(mid)) high=mid;
        else low=mid;
      }
      return Number(high)/100;
    }
    const result = {balance:threshold(0),goal:threshold(v.target),net:amount(net)};
    if (!v.sale) return result;
    const p=BigInt(v.sale), q=at(p);
    const fees={};
    for(const [k,x] of Object.entries(q.fees)) fees[k]=amount(x);
    return Object.assign(result,{
      fees, total:amount(q.total), revenue:amount(p*den), profit:amount(q.profit),
      each:round(q.profit,den)/100, margin:round(q.profit*10000n,p*den)/100,
      status:q.profit<0n?'loss':q.profit===0n?'even':q.profit>=p*BigInt(v.target)*S*(S+tax)?'hit':'under'
    });
  }
  return {calculate};
})();
if(typeof module!=='undefined') module.exports=Quote;
