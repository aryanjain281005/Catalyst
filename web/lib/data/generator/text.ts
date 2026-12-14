/** Invented names and hand-written sample posts for the demo business. */

export const FIRST_NAMES = [
  "Aarav", "Aditi", "Akash", "Ananya", "Arjun", "Bhavna", "Charan", "Deepa", "Dev", "Divya", "Farhan", "Gauri",
  "Harini", "Ishaan", "Jaya", "Karthik", "Kavya", "Lakshmi", "Manav", "Meera", "Naveen", "Neha", "Nikhil", "Pooja",
  "Pranav", "Priya", "Rahul", "Riya", "Rohan", "Sanjana", "Sara", "Shreya", "Siddharth", "Sneha", "Tanvi", "Tara",
  "Varun", "Vidya", "Vikram", "Zoya",
] as const;

export const LAST_NAMES = [
  "Agarwal", "Bose", "Chandran", "Das", "Fernandes", "Ghosh", "Iyer", "Joshi", "Kapoor", "Khan", "Kulkarni", "Kumar",
  "Menon", "Mishra", "Nair", "Patel", "Pillai", "Rao", "Reddy", "Shah", "Sharma", "Singh", "Subramanian", "Thomas", "Verma",
] as const;

export const POSTS: { title: string; caption: string; hashtags: string[]; campaign: number | null }[] = [
  { title: "Bored wall", caption: "Your wall called. It's bored. Send us a picture and we'll fix that.", hashtags: ["#hostelroom", "#posters", "#roomdecor"], campaign: 0 },
  { title: "Before and after", caption: "Same room. Same bed. Twelve prints later, different person.", hashtags: ["#beforeandafter", "#photowall", "#hostellife"], campaign: 0 },
  { title: "A3 or A2", caption: "A3 for above the desk. A2 for above the bed. Both for people who commit.", hashtags: ["#posters", "#roomdecor"], campaign: 0 },
  { title: "Fest posters", caption: "Fest in two weeks? 50 posters, one file, zero drama.", hashtags: ["#collegefest", "#eventposters", "#campuslife"], campaign: 1 },
  { title: "Send the meme", caption: "Yes, we print memes. No, we won't ask questions.", hashtags: ["#memes", "#customposter"], campaign: null },
  { title: "Club bulk deal", caption: "Clubs, this one's yours: 50 event posters from ₹4,999.", hashtags: ["#campusclubs", "#eventposters"], campaign: 1 },
  { title: "Cafe corner", caption: "Good coffee deserves a better wall behind it. Framed posters for cafes.", hashtags: ["#cafedecor", "#wallart"], campaign: 2 },
  { title: "Matte or gloss", caption: "Matte hides fingerprints. Gloss shows off. Which one are you?", hashtags: ["#printing", "#posters"], campaign: null },
  { title: "Photo wall how-to", caption: "Twelve photos, one evening, no nails. Here's how to lay out a photo wall.", hashtags: ["#photowall", "#diydecor"], campaign: null },
  { title: "Fest countdown", caption: "Fest posters ordered today are on your noticeboard this week.", hashtags: ["#collegefest", "#eventposters"], campaign: 1 },
  { title: "Frame it", caption: "Some posters deserve a frame. You know which one.", hashtags: ["#framedposter", "#wallart"], campaign: 2 },
  { title: "Customer walls", caption: "Show us your wall. Best one this week gets a free A3.", hashtags: ["#roomtour", "#hostelroom"], campaign: null },
  { title: "Cafe menu wall", caption: "Your menu changes. Your wall can too. Swap-in posters for cafes.", hashtags: ["#cafeowner", "#wallart"], campaign: 2 },
  { title: "Roommate gift", caption: "Best roommate gift: their worst photo, A2 size.", hashtags: ["#roommates", "#customposter"], campaign: null },
];
