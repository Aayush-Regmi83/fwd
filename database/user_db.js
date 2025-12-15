const mongoose = require('mongoose');

// Connect to MongoDB
mongoose.connect('mongodb://127.0.0.1:27017/userDB' );




const userSchema = mongoose.Schema({
    name: String,
    email: String,
    phone: String,
    // store references to pickups
    pickAdrs: [
        { type: mongoose.Schema.Types.ObjectId, ref: 'pickAdr' }
    ],
    // user reward points
    points: { type: Number, default: 0 },
    // redemption history
    redemptions: [
        {
            itemId: String,
            title: String,
            cost: Number,
            date: { type: Date, default: Date.now }
        }
    ]
});

const User = mongoose.model('User', userSchema);

module.exports = User;