const mongoose = require('mongoose');

// Connect to MongoDB
// mongoose.connect('mongodb://127.0.0.1:27017/pick_adr');




const adrSchema = mongoose.Schema({
    pickId: { type: mongoose.Schema.Types.ObjectId },
    name: String,
    device: String,
    detail: String,
    // contact details
    contactName: String,
    contactPhone: String,
    contactEmail: String,
    brand: String,
    quantity: Number,
    weight: Number,
    condition: String,
    preferredDate: Date,
    preferredTime: String,
    instructions: String,
    status: { type: String, default: 'scheduled' },
    createdAt: { type: Date, default: Date.now },
    completedAt: Date,
    completionRewarded: { type: Boolean, default: false },
    // optional coordinates for map markers
    lat: Number,
    lng: Number
});

const pickupAdr = mongoose.model('pickAdr', adrSchema);

module.exports = pickupAdr;