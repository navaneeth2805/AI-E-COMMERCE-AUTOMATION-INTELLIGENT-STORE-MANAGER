import { one, run, tx, now, id } from './db.ts';
import { product, customer, audit } from './commerce.ts';
export function seedDemo(s: string) {
    tx(() => {
        const items = [
            ['Orbit Desk Lamp', 'Lighting', 129, 6], ['Arc Wireless Headphones', 'Audio', 179, 42], ['Forma Daypack', 'Carry', 89, 68], ['Studio Mechanical Keyboard', 'Workspace', 149, 2], ['Contour Travel Mug', 'Objects', 32, 71], ['Slate Desk Mat', 'Workspace', 54, 97], ['Halo Table Clock', 'Objects', 69, 35], ['Fold Laptop Stand', 'Workspace', 79, 18]
        ];
        const names = ['Olivia Chen', 'Noah Williams', 'Maya Patel', 'Ethan Brooks', 'Sofia Reyes', 'Liam Parker', 'Ava Thompson', 'Lucas Martin', 'Isla Young', 'Arjun Shah', 'Emma Wilson', 'Leo Davis'];
        const products = items.map(([name, category, price, stock], i) => product(s, { name, category, price, cost: Math.round(+price * .43), stock_on_hand: stock, sku: 'FS-' + (1001 + i), supplier: 'Forma Design Co.' }));
        const customers = names.map((name, i) => customer(s, { name, email: 'customer' + (i + 1) + '@example.test' }));
        let n = 1000;
        const day = 86400000;
        for (let d = 89; d >= 0; d--) {
            const count = 1 + Math.floor((Math.sin(d * 1.4) + 1) * 1.8) + (d < 30 ? 1 : 0);
            for (let j = 0; j < count; j++) {
                const i = (d * 5 + j * 3) % items.length, q = 1 + (d + j) % 3;
                const date = new Date(Date.now() - d * day - j * 3600000).toISOString(), order = 'FS-' + (++n), paid = (n % 13 !== 0);
                run('INSERT INTO orders(store_id,order_id,customer_id,order_date,total,currency,payment_status,fulfillment_status,lifecycle_state) VALUES(?,?,?,?,?,?,?,?,?)', s, order, customers[(n * 7) % names.length], date, +items[i][2] * q, 'USD', paid ? 'PAID' : 'PENDING', paid ? (n % 4 ? 'Fulfilled' : 'Processing') : 'Unfulfilled', paid ? 'CONFIRMED' : 'PENDING');
                run('INSERT INTO order_items VALUES(?,?,?,?,?,?)', s, order, products[i], 'FS-' + (1001 + i), q, items[i][2]);
            }
        }
    });
    audit(s);
}
