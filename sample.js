// Selected rows from the 24 Dec 2026 public scan. Kept as input, not hardcoded
// verdicts. Only relevant references and a short claim excerpt are retained.
(function () {
  const sample = {
    repo:'vacanza/holidays', complete:true, warnings:[], date:'24 Dec 2026',
    issues:[
      {number:4835,title:'get_closest_holiday skips over years that have no holidays',comments:0},
      {number:4832,title:'Germany: add OPTIONAL category (Heiligabend, Silvester, Rosenmontag)',comments:3,discussionComplete:true,
        discussion:[{id:8026869837,user:{login:'Jakmaroli'},body:'… other states ? If it sounds good, could you assign this to me?'}]},
      {number:4771,title:'Invalid date slices populate the calendar before raising an error',comments:2,assignees:[{login:'varunudayshet'}]},
      {number:4827,title:'Add Hindi language support for Sierra Leone holidays',comments:0},
      {number:4825,title:'Isle of Man: TT Bank Holiday is wrong for 2027 and 2028',comments:0,assignees:[{login:'developerdevv'}]},
      {number:4831,title:'Add Arabic language support for Cyprus holidays',comments:0,assignees:[{login:'philo626'}]}
    ],
    pulls:[
      {number:4772,title:'Update `HolidayBase::__getitem__` method: fix invalid slices expanding calendar state',body:'Fixes #4771'},
      {number:4833,title:'Update Isle of Man holidays: fix 2027 and 2028 TT Bank Holiday dates',body:'See #4825'}
    ]
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = sample;
  else globalThis.ScoutSample = sample;
})();
