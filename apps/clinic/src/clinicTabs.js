export const clinicTabs = [
  { id: 'home', title: 'امروز', icon: 'home' },
  { id: 'calendar', title: 'نوبت‌ها', icon: 'calendar' },
  { id: 'people', title: 'مراجعان', icon: 'people' },
  { id: 'cash', title: 'صندوق', icon: 'wallet' },
].map((item) => ({ ...item, testId: 'root:' + item.id }));
