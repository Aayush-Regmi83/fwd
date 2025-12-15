const express = require('express');
const User = require('./database/user_db');
const pickupAdr = require('./database/pick-adr');
const bodyParser = require('body-parser');
const cookieParser = require('cookie-parser');
const expressAsyncHandler = require('express-async-handler');
const path = require('path');

const app = express();
const PORT = 3000;

/* ================= MIDDLEWARE ================= */
app.use(bodyParser.urlencoded({ extended: true }));
app.use(bodyParser.json());
app.use(cookieParser());
app.use(express.static(__dirname));

/* ================= ROUTES ================= */

// Default page → login
app.get('/', (req, res) => {
    res.sendFile(path.join(__dirname, 'index.html'));
});

/* ---------- LOGIN ---------- */
app.post('/login', async (req, res) => {
    try {
        const { name, email, phone } = req.body;

        let user = await User.findOne({ email });
        if (!user) {
            user = await User.create({ name, email, phone });
        }

        console.log('Logged in user:', user._id);
        // set a cookie so login persists across pages
        res.cookie('userId', user._id.toString(), { httpOnly: true, maxAge: 7 * 24 * 60 * 60 * 1000 });
        res.redirect(`/home.html?userId=${user._id}`);
    } catch (err) {
        console.error(err);
        res.status(500).send('Login error');
    }
});

/* ---------- PICKUP ---------- */
app.post('/pickup', async (req, res) => {
    try {
        const {
            userId,
            address,
            device,
            detail,
            lat,
            lng,
            contactName,
            contactPhone,
            contactEmail,
            brand,
            quantity,
            weight,
            condition,
            preferredDate,
            preferredTime,
            instructions
        } = req.body;

        // fallback to cookie if missing in POST body
        const resolvedUserId = userId || req.cookies && req.cookies.userId;
        if (!resolvedUserId) {
            return res.status(400).send('Please login first');
        }

        // Create pickup address
        const pickAdr = await pickupAdr.create({
            pickId: resolvedUserId,
            name: address,
            device,
            detail,
            contactName,
            contactPhone,
            contactEmail,
            brand,
            quantity: quantity ? Number(quantity) : undefined,
            weight: weight ? Number(weight) : undefined,
            condition,
            preferredDate: preferredDate ? new Date(preferredDate) : undefined,
            preferredTime,
            instructions,
            lat: lat ? Number(lat) : undefined,
            lng: lng ? Number(lng) : undefined
        });

        // Attach pickup to user and award reward points
        const user = await User.findById(resolvedUserId);
        if (!user) {
            return res.status(404).send('User not found');
        }

        user.pickAdrs = user.pickAdrs || [];
        user.pickAdrs.push(pickAdr._id);
        // Note: points are awarded when a pickup is completed, not when scheduled
        await user.save();

        // Redirect to pickups page where user can see scheduled pickups and highlight the newly created one
        res.redirect(`/pickups.html?userId=${resolvedUserId}`);
    } catch (err) {
        console.error(err);
        res.status(500).send('Pickup error');
    }
});

// Return all pickups as JSON for the map
app.get('/pickups', async (req, res) => {
    try {
        const pickups = await pickupAdr.find({});
        res.json(pickups);
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Server error' });
    }
});

// Return pickups for a specific user
app.get('/pickups/user/:id', async (req, res) => {
    try {
        const pickups = await pickupAdr.find({ pickId: req.params.id }).sort({ createdAt: -1 });
        res.json(pickups);
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Server error' });
    }
});

// Return single pickup by id
app.get('/pickup/:id', async (req, res) => {
    try {
        const p = await pickupAdr.findById(req.params.id);
        if (!p) return res.status(404).json({ error: 'Pickup not found' });
        res.json(p);
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Server error' });
    }
});



// Return user data (points etc.)
app.get('/user/:id', async (req, res) => {
    try {
        const user = await User.findById(req.params.id).select('-__v');
        if (!user) return res.status(404).json({ error: 'User not found' });
        res.json(user);
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Server error' });
    }
});

// Rewards catalog (static for now)
const rewardsCatalog = [
    { id: 'r1', title: '₹100 Voucher', cost: 500, description: 'Get ₹100 off partner stores' },
    { id: 'r2', title: 'Free Pickup', cost: 300, description: 'Free next scheduled pickup' },
    { id: 'r3', title: '5% Discount', cost: 800, description: '5% off on new device purchase' }
];

app.get('/rewards/catalog', (req, res) => {
    res.json(rewardsCatalog);
});

// Debug route to trigger auto-complete job immediately (useful for testing)
app.post('/debug/run-autocomplete', expressAsyncHandler(async (req, res) => {
    await autoCompleteScheduledPickups();
    res.json({ ok: true });
}));

// Debug: fix pickup's pickId (for testing only)
app.post('/debug/fix-pickup', expressAsyncHandler(async (req, res) => {
    const { pickupId, userId } = req.body;
    if (!pickupId || !userId) return res.status(400).json({ error: 'missing pickupId or userId' });
    const p = await pickupAdr.findById(pickupId);
    if (!p) return res.status(404).json({ error: 'pickup not found' });
    p.pickId = userId;
    await p.save();
    res.json({ ok: true, pickup: p });
}));

// Redeem a reward for a user
app.post('/rewards/redeem', expressAsyncHandler(async (req, res) => {
    const { userId, itemId } = req.body;
    if (!userId || !itemId) return res.status(400).json({ error: 'Missing userId or itemId' });

    const user = await User.findById(userId);
    if (!user) return res.status(404).json({ error: 'User not found' });

    const item = rewardsCatalog.find(r => r.id === itemId);
    if (!item) return res.status(404).json({ error: 'Item not found' });

    if ((user.points || 0) < item.cost) return res.status(400).json({ error: 'Insufficient points' });

    user.points = (user.points || 0) - item.cost;
    user.redemptions = user.redemptions || [];
    user.redemptions.push({ itemId: item.id, title: item.title, cost: item.cost });
    await user.save();

    res.json({ ok: true, user });
}));

/* ================= SERVER ================= */
app.listen(PORT, () => {
    console.log(`Server running at http://localhost:${PORT}`);
});

// Periodic job: mark pickups as completed when scheduled date/time has passed
async function autoCompleteScheduledPickups() {
    try {
        const now = new Date();
        // find pickups that are not completed and have a preferredDate
        const due = await pickupAdr.find({ status: { $ne: 'completed' }, preferredDate: { $exists: true, $ne: null } });
        for (const p of due) {
            // build scheduled datetime
            let scheduled = new Date(p.preferredDate);
            if (p.preferredTime) {
                // preferredTime expected in 'HH:MM' format
                const [hh, mm] = (p.preferredTime || '').split(':').map(x => Number(x));
                if (!Number.isNaN(hh)) scheduled.setHours(hh);
                if (!Number.isNaN(mm)) scheduled.setMinutes(mm);
                scheduled.setSeconds(0);
                scheduled.setMilliseconds(0);
            } else {
                // default to start of day
                scheduled.setHours(0,0,0,0);
            }

            if (scheduled <= now) {
                p.status = 'completed';
                p.completedAt = new Date();
                // award completion points once
                if (!p.completionRewarded) {
                    try {
                        const u = await User.findById(p.pickId);
                        if (u) {
                            u.points = (u.points || 0) + 100; // completion reward
                            await u.save();
                            p.completionRewarded = true;
                        }
                    } catch (err) {
                        console.error('Error rewarding user for pickup completion', err);
                    }
                }
                await p.save();
                console.log('Auto-completed pickup', p._id.toString());
            }
        }
    } catch (err) {
        console.error('Auto-complete job error', err);
    }
}

// Run job every minute
setInterval(autoCompleteScheduledPickups, 60 * 1000);
// Run once on startup
autoCompleteScheduledPickups();
