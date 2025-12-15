// Smooth scroll to sections
function scrollToSection(sectionId) {
    document.getElementById(sectionId).scrollIntoView({ behavior: 'smooth' });
}

// Initialize Map and markers
let map;
let selectedMarker = null;
let userLocationMarker = null;
// large logo icon for DB markers
const pickupIcon = L.icon({
    iconUrl: '/placeholder.png',
    iconSize: [36, 36],
    iconAnchor: [18, 36],
    popupAnchor: [0, -36]
});
// small icon for suggested nearby drops
const pickupIconSmall = L.icon({
    iconUrl: '/ewaste.webp',
    iconSize: [2, 2],
    iconAnchor: [12, 24],
    popupAnchor: [0, -20]
});
// layer to hold suggested markers so we can clear them easily
let suggestionLayer = null;

async function initMap() {
    map = L.map('map').setView([20.5937, 78.9629], 5); // Default: India-ish view
    // Light / white tile layer (CartoDB Positron)
    L.tileLayer('https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png', {
        attribution: '&copy; OpenStreetMap contributors &copy; CartoDB',
        maxZoom: 19
    }).addTo(map);

    suggestionLayer = L.layerGroup().addTo(map);

    // Try to show user's current location on load
    if (navigator.geolocation) {
        navigator.geolocation.getCurrentPosition(pos => {
            const lat = pos.coords.latitude;
            const lng = pos.coords.longitude;
            showUserLocation(lat, lng);
            map.setView([lat, lng], 13);
        }, err => {
            // ignore errors, keep default view
            console.warn('Geolocation unavailable:', err && err.message);
        }, { enableHighAccuracy: false, timeout: 5000 });
    }

    // handle clicks to set pickup location
    map.on('click', function(e) {
        setSelectedLocation(e.latlng.lat, e.latlng.lng);
    });

    // load pickups from server and display
    await loadPickupMarkers();
}

async function loadPickupMarkers() {
    try {
        const res = await fetch('/pickups');
        if (!res.ok) throw new Error('Failed to fetch pickups');
        const pickups = await res.json();

        if (!Array.isArray(pickups) || pickups.length === 0) {
            // if none in DB, add some random demo markers
            const demo = [
                { name: 'Downtown Drop-Off', device: 'all', lat: 40.7128, lng: -74.0060 },
                { name: 'Midtown Retail', device: 'all', lat: 40.7589, lng: -73.9851 }
            ];
            demo.forEach(p => addPickupMarker(p));
            return;
        }

        pickups.forEach(p => addPickupMarker(p));
    } catch (err) {
        console.error('Error loading pickups', err);
    }
}

function addPickupMarker(p) {
    const lat = Number(p.lat) || Number(p.latitude) || 0;
    const lng = Number(p.lng) || Number(p.longitude) || 0;
    if (!lat || !lng) return; // skip invalid coords

    L.marker([lat, lng], { icon: pickupIcon })
        .addTo(map)
        .bindPopup(`<strong>${escapeHtml(p.name || 'Pickup')}</strong><br/>Device: ${escapeHtml(p.device || '')}<br/>${escapeHtml(p.detail || '')}`);
}

function escapeHtml(s) {
    if (!s) return '';
    return s.replace(/[&<>"']/g, function (c) {
        return ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":"&#39;"})[c];
    });
}

async function setSelectedLocation(lat, lng) {
    // Use a simple dot marker (no logo) for the user's selected location
    if (selectedMarker) {
        selectedMarker.setLatLng([lat, lng]);
    } else {
        const dotIcon = L.divIcon({ className: 'selected-dot', iconSize: [14, 14] });
        selectedMarker = L.marker([lat, lng], { icon: dotIcon, draggable: true }).addTo(map);
        selectedMarker.on('dragend', function(e) {
            const p = e.target.getLatLng();
            setSelectedLocation(p.lat, p.lng);
        });
    }

    document.getElementById('lat').value = lat;
    document.getElementById('lng').value = lng;
    document.getElementById('selCoord').textContent = `Selected: ${lat.toFixed(5)}, ${lng.toFixed(5)}`;
    const addr = document.getElementById('addressInput');
    // If user hasn't manually entered an address, try reverse geocoding to provide a proper address
    if (addr && (!addr.value || addr.value.startsWith('Selected Location'))) {
        addr.value = `Selected Location (${lat.toFixed(5)}, ${lng.toFixed(5)})`;
        try {
            const resolved = await reverseGeocode(lat, lng);
            if (resolved) addr.value = resolved;
        } catch (err) {
            // ignore errors
        }
    }
}

// Show the user's current live location as a simple blue pointer (no logo)
function showUserLocation(lat, lng) {
    if (userLocationMarker) {
        userLocationMarker.setLatLng([lat, lng]);
    } else {
        const userIcon = L.divIcon({ className: 'user-dot', iconSize: [16,16] });
        userLocationMarker = L.marker([lat, lng], { icon: userIcon }).addTo(map).bindPopup('You are here');
    }
}

// // Form submission handler
// document.getElementById('login').addEventListener('submit', function(e) {
//     e.preventDefault();
//     alert('Hello User! You are registered. Thank you!');
//     document.
//     this.reset();
// });

// document.getElementById('pickupform').addEventListener('submit', function(e) {
//     e.preventDefault();
//     alert('Hello User! You are registered. Thank you!');
//     this.reset();
// });

// helper to read cookie
function getCookie(name) {
    const v = `; ${document.cookie}`;
    const parts = v.split(`; ${name}=`);
    if (parts.length === 2) return parts.pop().split(';').shift();
}

// Rewards demo: Add points (simulate)
function addPoints() {
    let userId = new URLSearchParams(window.location.search).get('userId');
    if (!userId) userId = getCookie('userId');
    if (!userId) return alert('Please login to earn points');
    // simulate earning 50 points by scheduling/recycle
    fetch(`/user/${userId}`)
        .then(r => r.json())
        .then(user => {
            user.points = (user.points || 0) + 50;
            // update server side points directly for this demo (not recommended for production without auth)
            return fetch(`/rewards/redeem`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ userId, itemId: 'r1' }) })
                .catch(()=>{}).then(()=>{
                    // fallback: update UI only
                    document.getElementById('points').textContent = user.points;
                    alert('50 points added! Total: ' + user.points);
                });
        }).catch(()=>{
            alert('Failed to add points');
        });
}

// load rewards catalog and render
async function loadRewards(userId) {
    try {
        const [catRes, userRes] = await Promise.all([fetch('/rewards/catalog'), fetch(`/user/${userId}`)]);
        const catalog = await catRes.json();
        const user = await userRes.json();

        // update points and tier
        updateRewardsUI(user);

        const catalogEl = document.getElementById('catalog');
        catalogEl.innerHTML = '';
        catalog.forEach(item => {
            const card = document.createElement('div');
            card.style.border = '1px solid #eee';
            card.style.padding = '10px';
            card.style.borderRadius = '8px';
            card.style.width = '220px';
            card.style.background = 'white';
            card.innerHTML = `<strong>${item.title}</strong><div style="color:#666">${item.description}</div><div style="margin-top:8px; font-weight:700">Cost: ${item.cost} pts</div>`;
            const btn = document.createElement('button');
            btn.textContent = 'Redeem';
            btn.style.marginTop = '8px';
            btn.style.background = '#228B22';
            btn.style.color = 'white';
            btn.style.border = 'none';
            btn.style.padding = '8px 10px';
            btn.style.borderRadius = '6px';
            btn.style.cursor = 'pointer';
            btn.addEventListener('click', async () => {
                if (!confirm(`Redeem ${item.title} for ${item.cost} points?`)) return;
                const r = await fetch('/rewards/redeem', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ userId, itemId: item.id }) });
                if (!r.ok) {
                    const err = await r.json();
                    return alert(err.error || 'Failed to redeem');
                }
                const data = await r.json();
                updateRewardsUI(data.user);
                renderRedemptions(data.user.redemptions || []);
                alert('Redeemed!');
            });
            card.appendChild(btn);
            catalogEl.appendChild(card);
        });

        renderRedemptions(user.redemptions || []);
    } catch (err) {
        console.error('Failed to load rewards', err);
    }
}

function updateRewardsUI(user) {
    document.getElementById('points').textContent = user.points || 0;
    // tiers example
    const tiers = [ { name: 'Bronze', min: 0 }, { name: 'Silver', min: 500 }, { name: 'Gold', min: 1500 }, { name: 'Platinum', min: 3000 } ];
    let current = tiers[0];
    for (let i = tiers.length-1; i>=0; i--) {
        if ((user.points||0) >= tiers[i].min) { current = tiers[i]; break; }
    }
    document.getElementById('tier').textContent = `Tier: ${current.name}`;
    const nextTier = tiers.find(t => t.min > (user.points||0));
    const progress = nextTier ? Math.min(100, Math.round(((user.points||0) - current.min) / (nextTier.min - current.min) * 100)) : 100;
    document.getElementById('progressBar').style.width = progress + '%';
}

function renderRedemptions(list) {
    const el = document.getElementById('redemptionsList');
    el.innerHTML = '';
    if (!list || !list.length) { el.innerHTML = '<em>No redemptions yet</em>'; return; }
    list.forEach(r => {
        const row = document.createElement('div');
        row.style.borderBottom = '1px solid #eee';
        row.style.padding = '6px 0';
        row.innerHTML = `<strong>${r.title}</strong> <span style="color:#666">• ${r.cost} pts</span><div style="color:#777; font-size:0.9rem">${new Date(r.date).toLocaleString()}</div>`;
        el.appendChild(row);
    });
}


// Initialize on load
document.addEventListener('DOMContentLoaded', function() {
    initMap();
    
    // Populate userId in pickup form from URL param (if present) or fallback to cookie
    const urlParams = new URLSearchParams(window.location.search);
    const paramUserId = urlParams.get('userId');
    let resolvedUserId = paramUserId || getCookie('userId');
    if (resolvedUserId) {
        const uidInput = document.getElementById('userId');
        if (uidInput) uidInput.value = resolvedUserId;

        // update My Pickups link to include userId
        const myPickLink = document.getElementById('myPickupsLink');
        if (myPickLink) myPickLink.href = `/pickups.html?userId=${resolvedUserId}`;

        // fetch user info (points)
        fetch(`/user/${resolvedUserId}`)
            .then(r => r.json())
            .then(user => {
                if (user && user.points !== undefined) {
                    document.getElementById('points').textContent = user.points;
                }
                // prefill contact fields
                if (user) {
                    const nameEl = document.getElementById('contactName');
                    const emailEl = document.getElementById('contactEmail');
                    const phoneEl = document.getElementById('contactPhone');
                    if (nameEl && !nameEl.value) nameEl.value = user.name || '';
                    if (emailEl && !emailEl.value) emailEl.value = user.email || '';
                    if (phoneEl && !phoneEl.value) phoneEl.value = user.phone || '';
                }
            })
            .catch(err => console.error('Failed to fetch user', err));

        // load rewards panel
        loadRewards(resolvedUserId);

        // poll user data every 25 seconds to refresh points (keeps rewards UI live)
        setInterval(async () => {
            try {
                const r = await fetch(`/user/${resolvedUserId}`);
                if (!r.ok) return;
                const u = await r.json();
                updateRewardsUI(u);
                renderRedemptions(u.redemptions || []);
            } catch (err) {
                // ignore polling errors
            }
        }, 25 * 1000);
    } else {
        // if not logged in, show a subtle notice (if UI element exists)
        const pts = document.getElementById('points');
        if (pts) pts.textContent = '0';
    }

    // Use my location button
    const locateBtn = document.getElementById('locateBtn');
    if (locateBtn) {
        locateBtn.addEventListener('click', () => {
            if (!navigator.geolocation) return alert('Geolocation not supported');
            locateBtn.disabled = true;

            // if we already have the user's location, reuse it
            if (userLocationMarker) {
                const p = userLocationMarker.getLatLng();
                setSelectedLocation(p.lat, p.lng);
                // also try to fill address via reverse geocoding
                reverseGeocode(p.lat, p.lng).then(addr => {
                    const addrEl = document.getElementById('addressInput');
                    if (addrEl && !addrEl.value) addrEl.value = addr;
                }).catch(()=>{});
                map.setView([p.lat, p.lng], 15);
                locateBtn.disabled = false;
                return;
            }

            navigator.geolocation.getCurrentPosition(pos => {
                const lat = pos.coords.latitude;
                const lng = pos.coords.longitude;
                showUserLocation(lat, lng);
                setSelectedLocation(lat, lng);
                map.setView([lat, lng], 15);
                locateBtn.disabled = false;
            }, err => {
                alert('Unable to get location');
                locateBtn.disabled = false;
            });
        });
    }


// Reverse geocode utility (uses Nominatim)
async function reverseGeocode(lat, lon) {
    try {
        const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lon)}`;
        const res = await fetch(url, { headers: { 'Accept': 'application/json' } });
        if (!res.ok) throw new Error('geocode failed');
        const data = await res.json();
        return data.display_name || `${lat.toFixed(5)}, ${lon.toFixed(5)}`;
    } catch (err) {
        console.warn('Reverse geocode failed', err);
        return `${lat.toFixed(5)}, ${lon.toFixed(5)}`;
    }
}


    // Find Drop-Off: show multiple random nearby locations with small icons
    const findDrop = document.getElementById('findDropBtn');
    if (findDrop) {
        findDrop.addEventListener('click', async () => {
            if (!navigator.geolocation) return alert('Geolocation not supported');

            findDrop.disabled = true;
            navigator.geolocation.getCurrentPosition(pos => {
                const lat = pos.coords.latitude;
                const lng = pos.coords.longitude;
                showRandomNearbyDropoffs(lat, lng, 4);
                findDrop.disabled = false;
            }, err => {
                alert('Unable to get location');
                // fallback: show a random near current map center
                const c = map.getCenter();
                showRandomNearbyDropoffs(c.lat, c.lng, 4);
                findDrop.disabled = false;
            });
        });
    }

    // Mobile menu toggle (basic)
    const hamburger = document.querySelector('.hamburger');
    const navMenu = document.querySelector('.nav-menu');
    hamburger.addEventListener('click', () => {
        navMenu.style.display = navMenu.style.display === 'flex' ? 'none' : 'flex';
    });

    // When pickup form submits, let normal POST happen; validate date and disable submit
    const pickupForm = document.getElementById('pickupForm');
    if (pickupForm) {
        // set min date for preferredDate
        const prefDate = document.getElementById('preferredDate');
        if (prefDate) {
            const today = new Date().toISOString().slice(0,10);
            prefDate.min = today;
        }

        pickupForm.addEventListener('submit', (e) => {
            const preferredDate = document.getElementById('preferredDate');
            if (preferredDate && preferredDate.value) {
                const sel = new Date(preferredDate.value);
                const now = new Date();
                if (sel < new Date(now.toDateString())) {
                    e.preventDefault();
                    alert('Please choose a valid preferred date (today or later)');
                    return;
                }
            }

            // require login (cookie or param)
            const urlParams = new URLSearchParams(window.location.search);
            const paramUserId = urlParams.get('userId');
            const resolvedUserId = paramUserId || getCookie('userId');
            if (!resolvedUserId) {
                e.preventDefault();
                alert('Please login first to schedule a pickup');
                window.location.href = '/';
                return;
            }

            // ensure hidden input has value
            const uidInput = document.getElementById('userId');
            if (uidInput && !uidInput.value) uidInput.value = resolvedUserId;

            // small UX: disable submit to prevent double submit
            const btn = pickupForm.querySelector('button[type="submit"]');
            if (btn) btn.disabled = true;
        });
    }

    // clear selection button
    const clearBtn = document.getElementById('clearSelection');
    if (clearBtn) {
        clearBtn.addEventListener('click', () => {
            // remove picked marker
            if (selectedMarker) {
                map.removeLayer(selectedMarker);
                selectedMarker = null;
            }
            // clear suggestion layer
            if (suggestionLayer) suggestionLayer.clearLayers();

            // clear fields except userId and contact info
            const fieldsToClear = ['addressInput','lat','lng','brand','weight','preferredDate','preferredTime','instructions'];
            fieldsToClear.forEach(id => { const el = document.getElementById(id); if (el) el.value = ''; });
            const qty = document.getElementById('quantity'); if (qty) qty.value = 1;
            const cond = document.getElementById('condition'); if (cond) cond.value = 'good';
            const selCoord = document.getElementById('selCoord'); if (selCoord) selCoord.textContent = '';
            const agree = document.getElementById('agree'); if (agree) agree.checked = false;
        });
    }

    // Show several suggested drop-off points at random nearby locations
    function showRandomNearbyDropoffs(lat, lng, count = 3) {
        // clear previous suggestions
        if (suggestionLayer) suggestionLayer.clearLayers();

        const markers = [];
        for (let i = 0; i < count; i++) {
            const distance = 200 + Math.random() * 1800; // meters
            const bearing = Math.random() * Math.PI * 2;
            const dest = destinationLatLng(lat, lng, distance, bearing);

            const popupHtml = `<strong>Suggested Drop-Off</strong><br/>Approx. ${Math.round(distance)}m away<br/><button class="use-here">Use this location</button>`;
            const m = L.marker([dest.lat, dest.lng], { icon: pickupIconSmall });
            m.bindPopup(popupHtml);
            m.addTo(suggestionLayer);
            markers.push({ marker: m, lat: dest.lat, lng: dest.lng, distance });

            m.on('popupopen', function(e) {
                const popupEl = e.popup.getElement();
                if (!popupEl) return;
                const btn = popupEl.querySelector('.use-here');
                if (btn) {
                    btn.addEventListener('click', () => {
                        setSelectedLocation(dest.lat, dest.lng);
                        const addr = document.getElementById('addressInput');
                        if (addr) addr.value = `Suggested Drop-Off (${dest.lat.toFixed(5)}, ${dest.lng.toFixed(5)})`;
                        scrollToSection('schedule');
                        m.closePopup();
                    });
                }
            });
        }

        // zoom to show all suggestions (or center on first)
        if (markers.length === 1) {
            map.setView([markers[0].lat, markers[0].lng], 15);
        } else if (markers.length > 1) {
            const group = L.featureGroup(markers.map(x => x.marker));
            map.fitBounds(group.getBounds().pad(0.3));
        }
    }

    // Compute destination point given start, distance (meters) and bearing (radians)
    function destinationLatLng(lat, lng, distance, bearing) {
        const R = 6371000; // metres
        const φ1 = lat * Math.PI/180;
        const λ1 = lng * Math.PI/180;
        const δ = distance / R;
        const θ = bearing;

        const sinφ2 = Math.sin(φ1)*Math.cos(δ) + Math.cos(φ1)*Math.sin(δ)*Math.cos(θ);
        const φ2 = Math.asin(sinφ2);
        const y = Math.sin(θ)*Math.sin(δ)*Math.cos(φ1);
        const x = Math.cos(δ)-Math.sin(φ1)*Math.sin(φ2);
        const λ2 = λ1 + Math.atan2(y, x);

        return { lat: φ2*180/Math.PI, lng: λ2*180/Math.PI };
    }
});

