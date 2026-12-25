// What the clothes say. Each line is a condition and a text. A line is only used when its condition is true, so the
// clothes never say anything the app doesn't know. The conditions and gaps are in factsAbout() in messages.js.
//
// Gaps: {me} and {partner} are pieces, written after "your". They can be plural (jeans) or not (top), so never let a
// verb depend on them. The newest message is drawn in dots: only letters, digits and ? ! . , : ' - & + can be used.

const LINES = [
  // Always true
  ["any", "Pick me! I go with literally everything you own."],
  ["any", "Are you a mirror? Because I look so good on you."],
  ["any", "Hey you. Come here often? The closet, I mean."],
  ["any", "I'm not saying I'm the one. But try me on."],
  ["any", "Stop scrolling. Start getting dressed."],
  ["any", "Roses are red, this closet is tight. Take me out and treat me right."],
  ["any", "You. Me. A full-length mirror."],
  ["any", "Guess who? It's your {me}. I'm not good at games."],
  ["any", "It's your {me}. Are you free tonight?"],
  ["any", "Don't overthink it. Just put me on."],
  ["any", "I'd swipe right on us."],
  ["any", "Good outfits start with me. I don't make the rules."],
  ["any", "This is your sign. I'm the sign."],
  ["any", "Wear me once and tell me you don't feel it."],
  ["any", "I don't bite. Unless that's the look."],
  ["any", "Main character energy, available now, in your closet."],
  ["any", "Somebody has to make an entrance. Take me."],
  ["any", "If looks could text. Oh wait."],
  ["any", "Let's get out of this closet and cause a scene."],
  ["any", "Me? On you? Groundbreaking."],
  ["any", "Not to be dramatic, but I was made for you."],
  ["any", "A word from your {me}: yes. The answer is yes."],
  ["any", "Let's make the mirror jealous."],
  ["any", "I clean up well. So do you."],
  ["any", "Take me out. Anywhere. I'm not picky."],
  ["any", "I have no plans today. Hint hint."],
  ["any", "I look good in here. I'd look better on you."],
  ["any", "Is it hot in here or is it just your {me}?"],
  ["any", "Tell the others I said sorry. It's my turn."],
  ["any", "You bring the attitude. I'll bring the outfit."],
  ["any", "Blink twice if you want to wear me."],
  ["any", "Come on. One little twirl."],
  ["any", "Plot twist: you wear your {me} today."],
  ["any", "Let's give them something to talk about."],
  ["any", "Put the phone down and pick me up."],
  ["any", "Warning: wearing me may cause compliments."],
  ["any", "I'm ready when you are. I've been ready."],
  ["any", "Dear you, please wear me. Love, your {me}."],
  ["any", "Act natural. Reach in. Grab me."],
  ["any", "Nothing to wear? Rude. I'm right here."],
  ["any", "Be honest. You were thinking about me."],
  ["any", "Confidence looks good on you. So do I."],

  // Another piece to wear it with
  ["partner", "Me, your {partner}, 8pm. Don't be late."],
  ["partner", "I've got a crush on your {partner}. Set us up?"],
  ["partner", "Your {partner} and I would make a very cute couple."],
  ["partner", "Me plus your {partner}. You do the maths."],
  ["partner", "I can't stop looking at your {partner}."],
  ["partner", "Put me next to your {partner} and watch what happens."],
  ["partner", "Tell your {partner} I said hey."],
  ["partner", "I'd look so good with your {partner}. XOXO"],
  ["partner", "Double date? You, me and your {partner}."],
  ["partner", "Your {partner} or me? Trick question. Both."],

  // Not worn for a while: a week, then three
  ["waited", "Day {days} at the back of the closet. It's dark in here."],
  ["waited", "{days} days. Not that I'm counting. I'm counting."],
  ["waited", "It's been {days} days. I've started talking to the shelf."],
  ["waited", "{days} days apart. Distance makes the outfit grow fonder."],
  ["waited", "Remember me? It's been {days} days."],
  ["waited", "After {days} days I'd settle for a quick try-on."],
  ["missed", "Miss me? You haven't worn me in {weeks} weeks."],
  ["missed", "Is it me? {weeks} weeks is a long time to think about it."],
  ["missed", "We need to talk. It's been {weeks} weeks."],
  ["missed", "{weeks} weeks of silence. Bold of you."],
  ["missed", "{weeks} weeks on this shelf. I'm basically decor now."],

  // Never marked as worn
  ["never", "You've never tapped Wore this for me. I noticed."],
  ["never", "{age} days in your closet and no date yet. Fix it?"],
  ["never", "Still waiting for our first date. How's today?"],
  ["never", "My Wore this count is zero. Let's make it one."],

  // Just added
  ["fresh", "I just moved in and I already have a crush on you."],
  ["fresh", "New here. Show me around?"],
  ["fresh", "New in your closet and ready to be shown off."],

  // Worn a lot, or just now
  ["often", "You wore me {month} times this month. Obsessed much?"],
  ["often", "{month} times this month. Should we make it official?"],
  ["often", "{month} dates this month. People will talk."],
  ["yesterday", "Yesterday was fun. Same again today?"],
  ["yesterday", "We were out together yesterday. I'm still blushing."],
  ["regular", "We've been out {total} times. That's basically a relationship."],
  ["regular", "{total} dates and counting. Do I get my own drawer?"],

  // Saved looks
  ["popular", "I'm in {looks} of your saved looks. Kind of a big deal."],
  ["named", "Your {look} look has me in it. Shall we?"],
  ["named", "You named a look {look} and put me in it. Swoon."],
  ["unsaved", "I'm not in any of your saved looks. Yet."],

  // The rest of the closet
  ["crowd", "{others} other pieces in here and I'm the one texting you."],
  ["rivals", "You have {kinds} {kind}. We both know I'm the favourite."],

  // Colour and style
  ["coloured", "Feeling {colour} today? I know I am."],
  ["coloured", "Today's forecast: {colour}. Very {colour}."],
  ["black", "Black goes with everything. I'm just saying."],
  ["pink", "Think pink. Then think of me."],
  ["red", "Red means stop. And stare."],
  ["white", "I'm in white. Keep the red wine at a distance."],
  ["dressy", "I'm a bit dressed up. You should be too."],
  ["dressy", "Overdressed? Never heard of it."],
  ["casual", "No plans? Perfect. I'm the no plans type."],
  ["casual", "Low effort, high impact. That's me."],

  // What it is
  ["top", "I give great hugs. Ask your shoulders."],
  ["top", "You're the top. No wait, I'm the top."],
  ["bottom", "I've got you covered. From the waist down."],
  ["bottom", "Behind every great outfit, there's me."],
  ["jeans", "You and me? It's in our jeans."],
  ["skirt", "I was born to twirl. Let's go."],
  ["shoes", "One step at a time. Step one: me."],
  ["shoes", "Sole mates. That's us."],
  ["shoes", "I'd walk miles with you. Start with the front door."],
  ["heels", "Life is short. I can fix that. Love, your heels."],
  ["boots", "Give me the boot. Both of them."],

  // The day it is sent
  ["monday", "Monday needs a better outfit. Hi."],
  ["friday", "It's Friday. You know what to do."],
  ["friday", "Friday called. It wants us both."],
  ["weekend", "It's the weekend. Take me somewhere."],
];
