// Waymo shows only for addresses in cities where anyone can book a Waymo in the Waymo app.
// Austin and Atlanta book Waymo through Uber, so the Uber link covers them.
// List checked December 2026 (robotaxiatlas.com/operators/waymo). Update it as Waymo grows.
window.AL_WAYMO_CITIES = [
  // Phoenix area
  'Phoenix', 'Scottsdale', 'Tempe', 'Mesa', 'Chandler', 'Gilbert', 'Glendale, AZ',
  // San Francisco Bay Area
  'San Francisco', 'Daly City', 'South San Francisco', 'San Mateo', 'Redwood City', 'Palo Alto', 'Mountain View', 'Sunnyvale', 'Santa Clara', 'San Jose', 'Los Altos', 'Menlo Park',
  // Los Angeles area
  'Los Angeles', 'Santa Monica', 'Culver City', 'West Hollywood', 'Beverly Hills', 'Inglewood',
  // Texas
  'San Antonio', 'Dallas', 'Houston',
  // Florida
  'Miami', 'Miami Beach', 'Coral Gables', 'Orlando', 'Tampa',
  // Others
  'Nashville', 'San Diego', 'Denver', 'Las Vegas',
];
window.AL_waymoHere = function (addr) {
  const a = ' ' + String(addr || '').toLowerCase().replace(/[^a-z0-9,]+/g, ' ') + ' ';
  return window.AL_WAYMO_CITIES.some((c) => {
    const [city, st] = c.toLowerCase().split(/,\s*/);
    const i = a.indexOf(' ' + city + ' ') >= 0 ? a.indexOf(' ' + city + ' ') : a.indexOf(' ' + city + ',');
    if (i < 0) return false;
    return !st || a.slice(i + city.length + 1).includes(' ' + st + ' ');
  });
};
