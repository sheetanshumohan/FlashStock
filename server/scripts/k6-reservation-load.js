import http from "k6/http";
import { check } from "k6";
import { Counter } from "k6/metrics";

// 500 reservation attempts by 50 virtual users against 200 units.
// Requires ADMIN_EMAIL, ADMIN_PASSWORD and a raised RESERVATION_RATE_LIMIT_MAX.
const STOCK = 200;
const ATTEMPTS = 500;
const base = __ENV.BASE_URL || "http://localhost:5000";

const created = new Counter("reservations_created");
const rejected = new Counter("stock_rejections");
const unexpected = new Counter("unexpected_responses");

http.setResponseCallback(http.expectedStatuses(200, 201, 409));

export const options = {
    scenarios: {
        burst: { executor: "shared-iterations", vus: 50, iterations: ATTEMPTS, maxDuration: "2m" },
    },
    summaryTrendStats: ["avg", "med", "p(95)", "p(99)", "max"],
    thresholds: {
        reservations_created: [`count==${STOCK}`],
        stock_rejections: [`count==${ATTEMPTS - STOCK}`],
        unexpected_responses: ["count==0"],
        http_req_failed: ["rate==0"],
    },
};

const json = (token, extra = {}) => ({
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}`, ...extra },
});

export function setup() {
    const login = http.post(`${base}/api/auth/login`,
        JSON.stringify({ email: __ENV.ADMIN_EMAIL, password: __ENV.ADMIN_PASSWORD }),
        { headers: { "Content-Type": "application/json" } });
    const token = login.json("token");
    const product = http.post(`${base}/api/products`,
        JSON.stringify({ name: "Load Test", sku: `LOAD-${Date.now()}`, price: 100, initialStock: STOCK }),
        json(token));

    if (product.status !== 201) throw new Error(`Setup failed: ${login.status}/${product.status}`);

    return { token, productId: product.json("data._id") };
}

export default function ({ token, productId }) {
    const response = http.post(`${base}/api/products/${productId}/reservations`,
        JSON.stringify({ quantity: 1 }),
        { ...json(token, { "Idempotency-Key": `load-${productId}-${__VU}-${__ITER}` }), tags: { name: "reserve" } });

    if (response.status === 201) created.add(1);
    else if (response.status === 409 && response.json("message") === "Insufficient available stock") rejected.add(1);
    else unexpected.add(1);

    check(response, { "created or sold out": (r) => r.status === 201 || r.status === 409 });
}
