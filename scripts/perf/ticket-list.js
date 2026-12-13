/**
 * k6 load test (SC-002): 50 concurrent users; p95 < 2 s for ticket list, ticket detail and
 * dashboard views with ~50,000 tickets. Requires seed-50k.sql and demo users.
 *
 *   docker run --rm -i --network host -e BASE_URL=http://localhost:8080 \
 *     -e EMAIL=lead.desk@demo.local -e PASSWORD=DemoPassword123 grafana/k6:0.55.0 run - < scripts/perf/ticket-list.js
 */
/* global __ENV, __ITER */
import http from 'k6/http';
import { check, sleep } from 'k6';

const BASE = (__ENV.BASE_URL || 'http://localhost:8080') + '/api/v1';

export const options = {
  scenarios: { staff: { executor: 'constant-vus', vus: 50, duration: __ENV.DURATION || '60s' } },
  thresholds: {
    'http_req_duration{view:list}': ['p(95)<2000'],
    'http_req_duration{view:detail}': ['p(95)<2000'],
    'http_req_duration{view:dashboard}': ['p(95)<2000'],
    http_req_failed: ['rate<0.01'],
  },
};

export function setup() {
  const login = (email, password) =>
    http.post(`${BASE}/auth/login`, JSON.stringify({ email, password }), { headers: { 'Content-Type': 'application/json' } });
  const lead = login(__ENV.EMAIL || 'lead.desk@demo.local', __ENV.PASSWORD || 'DemoPassword123');
  check(lead, { 'lead login ok': (r) => r.status === 200 });
  const auth = { Authorization: `Bearer ${lead.json('accessToken')}` };
  const page = http.get(`${BASE}/tickets?pageSize=100`, { headers: auth });
  const refs = page.json('items').map((t) => t.reference);
  return { auth, refs };
}

export default function (data) {
  const params = (view) => ({ headers: data.auth, tags: { view } });
  const statuses = ['NEW', 'IN_PROGRESS', 'PENDING_USER', 'RESOLVED'];
  const list = http.get(`${BASE}/tickets?status=${statuses[__ITER % 4]}&sort=priority&page=${1 + (__ITER % 20)}&pageSize=25`, params('list'));
  check(list, { 'list 200': (r) => r.status === 200 });
  const search = http.get(`${BASE}/tickets?q=VPN&pageSize=25`, params('list'));
  check(search, { 'search 200': (r) => r.status === 200 });
  const ref = data.refs[__ITER % data.refs.length];
  check(http.get(`${BASE}/tickets/${ref}`, params('detail')), { 'detail 200': (r) => r.status === 200 });
  const reports = ['open-tickets', 'sla-compliance', 'trends', 'team-performance', 'category-analysis'];
  check(http.get(`${BASE}/reports/${reports[__ITER % 5]}`, params('dashboard')), { 'dashboard 200': (r) => r.status === 200 });
  sleep(1);
}
