import { count, eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  communityGroups,
  communityPosts,
  familyEvents,
  financeEntries,
  householdMembers,
  householdMessages,
  householdTasks,
  households,
  notifications,
  postComments,
  recipes,
  safetyPins,
  users,
} from '../db/schema.ts';

let seedPromise: Promise<void> | null = null;

export async function ensureGlobalSeedData(): Promise<void> {
  if (seedPromise) return seedPromise;
  seedPromise = runGlobalSeed().catch((err) => {
    seedPromise = null;
    console.error('Global seed failed:', err);
  });
  return seedPromise;
}

async function runGlobalSeed(): Promise<void> {
  const existingGroups = await db.select({ value: count() }).from(communityGroups);
  if ((existingGroups[0]?.value ?? 0) === 0) {
    await db.insert(communityGroups).values([
      {
        slug: 'yangon-moms',
        name: 'Yangon Moms Circle',
        nameMm: 'ရန်ကုန် မေမေများ',
        description: 'Daily market prices, power schedules, school tips, and neighborhood support across Yangon.',
        groupType: 'township',
        memberCount: 1840,
      },
      {
        slug: 'newborn-0-12m',
        name: 'Newborn & Infant (0-12m)',
        nameMm: 'မွေးကင်းစနှင့် ရင်သွေးငယ်',
        description: 'Feeding, sleep routines, vaccination schedules, and verified midwife & pediatrician advice.',
        groupType: 'topic',
        memberCount: 920,
      },
      {
        slug: 'home-bakers',
        name: 'Home Business & Kitchen',
        nameMm: 'အိမ်တွင်းစီးပွားရေး မေမေများ',
        description: 'Pricing snacks, homemade curries, packaging suppliers, and delivery tips for Eain Twinn Sipwayay.',
        groupType: 'topic',
        memberCount: 645,
      },
      {
        slug: 'sanchaung-yankin',
        name: 'Yankin & Sanchaung Neighbors',
        nameMm: 'ရန်ကင်းနှင့် စမ်းချောင်း',
        description: 'Local clinic hours, safe walking routes, fresh produce vendors, and neighbor alerts.',
        groupType: 'township',
        memberCount: 510,
      },
    ]);
  }

  const existingRecipes = await db.select({ value: count() }).from(recipes);
  if ((existingRecipes[0]?.value ?? 0) === 0) {
    await db.insert(recipes).values([
      {
        householdId: null,
        title: 'Home-Style Mohinga',
        titleMm: 'အိမ်ချက် မုန့်ဟင်းခါး',
        prepMinutes: 45,
        servings: 6,
        estimatedCostMmk: 11500,
        imageUrl: '/src/assets/images/recipe_mohinga_bowl_1797500265565.jpg',
        tags: 'Breakfast · Family Favorite',
        ingredientsJson: [
          { name: 'Catfish or Nga-Khu (ငါးခူ)', qty: '40 tical', estMmk: 5500 },
          { name: 'Mohinga Rice Noodles (မုန့်ဖတ်)', qty: '1 viss', estMmk: 2200 },
          { name: 'Banana Stem & Lemongrass', qty: '1 bundle', estMmk: 1200 },
          { name: 'Roasted Chickpea Flour', qty: '150 g', estMmk: 1000 },
          { name: 'Eggs, Cilantro & Lime', qty: '4 eggs + herbs', estMmk: 1600 },
        ],
        stepsJson: [
          'Boil catfish with lemongrass, ginger, and fish sauce, then flake the fish cleanly.',
          'Pound shallots, garlic, turmeric, and lemongrass into a fragrant paste and sauté in oil.',
          'Simmer stock with chickpea flour slurry, flaked fish, banana stem slices, and whole baby shallots.',
          'Serve hot over rice noodles topped with boiled egg, crispy fritters, cilantro, and lime.',
        ],
      },
      {
        householdId: null,
        title: 'Classic Laphet Thoke',
        titleMm: 'လက်ဖက်သုပ်',
        prepMinutes: 15,
        servings: 4,
        estimatedCostMmk: 4800,
        imageUrl: '/src/assets/images/recipe_tea_leaf_salad_1797500264997.jpg',
        tags: 'Quick Snack · Budget Friendly',
        ingredientsJson: [
          { name: 'Pickled Tea Leaves (နှပ်လက်ဖက်)', qty: '1 pack', estMmk: 1500 },
          { name: 'Crispy Fried Beans & Peanuts', qty: '150 g', estMmk: 1800 },
          { name: 'Tomatoes & Green Cabbage', qty: '2 tomatoes + 1/4 head', estMmk: 900 },
          { name: 'Toasted Sesame & Garlic Oil', qty: '3 tbsp', estMmk: 600 },
        ],
        stepsJson: [
          'Massage pickled tea leaves with a pinch of salt, lime juice, and fragrant garlic oil.',
          'Finely shred cabbage and dice ripe tomatoes.',
          'Plate tea leaves in the center and arrange peanuts, crispy beans, sesame, and veggies around it.',
          'Toss right before serving so the beans stay crunchy.',
        ],
      },
      {
        householdId: null,
        title: 'Potato & Egg Curry (Thayaw)',
        titleMm: 'အာလူး ကြက်ဥ ချက်',
        prepMinutes: 25,
        servings: 4,
        estimatedCostMmk: 6200,
        imageUrl: null,
        tags: 'Weeknight Dinner · Under 7,000 MMK',
        ingredientsJson: [
          { name: 'Potatoes (အာလူး)', qty: '50 tical', estMmk: 1800 },
          { name: 'Duck or Chicken Eggs', qty: '6 eggs', estMmk: 2700 },
          { name: 'Onions, Garlic & Tomatoes', qty: '250 g', estMmk: 1100 },
          { name: 'Turmeric, Paprika & Fish Sauce', qty: 'Pantry staples', estMmk: 600 },
        ],
        stepsJson: [
          'Boil and peel eggs, scoring lightly so the curry flavor absorbs.',
          'Sauté sliced onions, garlic, ginger, and turmeric until golden, then cook down diced tomatoes.',
          'Add potato cubes with a splash of water and simmer until tender.',
          'Fold in boiled eggs, finish with cilantro and green chili, and serve with steamed rice.',
        ],
      },
    ]);
  }

  // Ensure verified community experts exist for seeded community posts and Safe Map
  const existingUsers = await db.select({ value: count() }).from(users);
  if ((existingUsers[0]?.value ?? 0) === 0) {
    const [drKhin, midwifeMay, bakerHnin] = await db
      .insert(users)
      .values([
        {
          uid: 'seed-pediatrician-khin',
          email: 'dr.khin@eainshinma.org',
          displayName: 'Dr. Khin Mar Wai',
          township: 'Yankin',
          verifiedRole: 'Verified Pediatrician',
          isVerified: true,
        },
        {
          uid: 'seed-midwife-may',
          email: 'midwife.may@eainshinma.org',
          displayName: 'Sayama May Thu',
          township: 'Sanchaung',
          verifiedRole: 'Verified Midwife',
          isVerified: true,
        },
        {
          uid: 'seed-mom-hnin',
          email: 'hnin.baker@eainshinma.org',
          displayName: 'Ma Hnin Ei',
          township: 'Tamwe',
          verifiedRole: 'Community Moderator',
          isVerified: true,
        },
      ])
      .returning();

    const existingPosts = await db.select({ value: count() }).from(communityPosts);
    if ((existingPosts[0]?.value ?? 0) === 0 && drKhin && midwifeMay && bakerHnin) {
      const insertedPosts = await db
        .insert(communityPosts)
        .values([
          {
            authorUserId: drKhin.id,
            authorName: drKhin.displayName,
            authorVerifiedRole: drKhin.verifiedRole,
            groupSlug: 'newborn-0-12m',
            title: 'Seasonal fever & hydration signs for babies under 1 year',
            body: 'Moms, with humid weather shifts this week, keep breastmilk or oral rehydration handy. Please seek a clinic immediately if a baby under 3 months has a fever above 38°C, refuses feeds, or has sunken soft spots (ငယ်ထိပ်ချိုင့်ခြင်း).',
            imageDataUrl: null,
            isAnonymous: false,
            likeCount: 42,
            hugCount: 18,
            helpfulCount: 64,
            commentCount: 2,
          },
          {
            authorUserId: bakerHnin.id,
            authorName: bakerHnin.displayName,
            authorVerifiedRole: bakerHnin.verifiedRole,
            groupSlug: 'yangon-moms',
            title: 'Morning fresh greens & fish prices at Yankin Market today',
            body: 'Went early at 6:30 AM—water spinach and roselle leaves are very fresh today (500–700 MMK per bunch). Cooking oil prices stayed steady at the corner wholesale stall.',
            imageDataUrl: '/src/assets/images/community_yangon_market_1797500265297.jpg',
            isAnonymous: false,
            likeCount: 31,
            hugCount: 5,
            helpfulCount: 29,
            commentCount: 1,
          },
          {
            authorUserId: midwifeMay.id,
            authorName: midwifeMay.displayName,
            authorVerifiedRole: midwifeMay.verifiedRole,
            groupSlug: 'home-bakers',
            title: 'Tracking ingredient costs properly for home food orders',
            body: 'When pricing weekend Mohinga or Mont Let Saung orders from home, remember to include cooking gas/electricity and takeaway boxes in your cost ledger so your profit stays accurate.',
            imageDataUrl: null,
            isAnonymous: false,
            likeCount: 24,
            hugCount: 9,
            helpfulCount: 37,
            commentCount: 0,
          },
        ])
        .returning();

      const firstPost = insertedPosts[0];
      const secondPost = insertedPosts[1];
      if (firstPost) {
        const [parentComment] = await db
          .insert(postComments)
          .values({
            postId: firstPost.id,
            parentCommentId: null,
            authorUserId: midwifeMay.id,
            authorName: midwifeMay.displayName,
            authorVerifiedRole: midwifeMay.verifiedRole,
            isAnonymous: false,
            body: 'Thank you Doctor! Counting wet diapers (at least 6 per day) is also a great home check for moms.',
          })
          .returning();

        if (parentComment) {
          await db.insert(postComments).values({
            postId: firstPost.id,
            parentCommentId: parentComment.id,
            authorUserId: drKhin.id,
            authorName: drKhin.displayName,
            authorVerifiedRole: drKhin.verifiedRole,
            isAnonymous: false,
            body: 'Yes! Fewer than 4 wet diapers in 24 hours is a clear sign to visit a pediatrician.',
          });
        }
      }
      if (secondPost) {
        await db.insert(postComments).values({
          postId: secondPost.id,
          parentCommentId: null,
          authorUserId: midwifeMay.id,
          authorName: midwifeMay.displayName,
          authorVerifiedRole: midwifeMay.verifiedRole,
          isAnonymous: false,
          body: 'Thanks for sharing the morning update, Ma Hnin! Saved me a trip across town.',
        });
      }
    }

    const existingPins = await db.select({ value: count() }).from(safetyPins);
    if ((existingPins[0]?.value ?? 0) === 0 && drKhin && bakerHnin && midwifeMay) {
      const now = Date.now();
      const plus48h = new Date(now + 48 * 3600 * 1000);
      const plus72h = new Date(now + 72 * 3600 * 1000);
      const plus1yr = new Date(now + 365 * 24 * 3600 * 1000);

      await db.insert(safetyPins).values([
        {
          reporterUserId: bakerHnin.id,
          category: 'poor_lighting',
          title: 'Streetlights out along Yan Pyay Lane',
          description: 'Three streetlamps are off during power cuts after 7 PM. Walk in pairs or take a well-lit main road.',
          township: 'Yankin',
          lat: 16.8268,
          lng: 96.1654,
          isAnonymous: false,
          confirmCount: 4,
          expiresAt: plus72h,
        },
        {
          reporterUserId: midwifeMay.id,
          category: 'snatching_risk',
          title: 'Bag/phone snatching warning near bus stop',
          description: 'Keep phones tucked inside bags when waiting near evening traffic at Sanchaung junction.',
          township: 'Sanchaung',
          lat: 16.8054,
          lng: 96.1362,
          isAnonymous: true,
          confirmCount: 3,
          expiresAt: plus48h,
        },
        {
          reporterUserId: drKhin.id,
          category: 'safe_haven',
          title: 'Yankin 24h Family Clinic & Pharmacy',
          description: 'Well-lit 24-hour clinic entrance with security guard and emergency pediatric care.',
          township: 'Yankin',
          lat: 16.8235,
          lng: 96.1612,
          isAnonymous: false,
          confirmCount: 12,
          expiresAt: plus1yr,
        },
        {
          reporterUserId: drKhin.id,
          category: 'safe_haven',
          title: 'Asia Royal 24h Emergency & Pharmacy',
          description: 'Verified Safe Haven: 24-hour emergency desk, bright parking area, and ambulance access.',
          township: 'Sanchaung',
          lat: 16.8008,
          lng: 96.1388,
          isAnonymous: false,
          confirmCount: 18,
          expiresAt: plus1yr,
        },
        {
          reporterUserId: bakerHnin.id,
          category: 'road_hazard',
          title: 'Standing water near Tamwe market corner',
          description: 'Deep puddle and uneven drain cover after rain; stroller and motorbike riders use caution.',
          township: 'Tamwe',
          lat: 16.8115,
          lng: 96.1742,
          isAnonymous: false,
          confirmCount: 2,
          expiresAt: plus72h,
        },
        {
          reporterUserId: midwifeMay.id,
          category: 'checkpoint_delay',
          title: 'Heavy school & market bottleneck',
          description: 'Expect 15–20 min traffic slowdowns between 7:45 AM and 8:45 AM near Hledan junction.',
          township: 'Kamayut',
          lat: 16.8256,
          lng: 96.1305,
          isAnonymous: false,
          confirmCount: 5,
          expiresAt: plus48h,
        },
      ]);
    }
  }
}

export async function provisionPersonalHouseholdForUser(user: {
  id: number;
  displayName: string;
}) {
  const existingMembership = await db
    .select()
    .from(householdMembers)
    .where(eq(householdMembers.userId, user.id))
    .limit(1);

  if (existingMembership[0]) {
    const hh = await db
      .select()
      .from(households)
      .where(eq(households.id, existingMembership[0].householdId))
      .limit(1);
    if (hh[0]) {
      return { household: hh[0], member: existingMembership[0] };
    }
  }

  const code = `ESM${Math.floor(100 + Math.random() * 900)}`;
  const [household] = await db
    .insert(households)
    .values({
      name: `${user.displayName.split(' ')[0]}'s Family Home`,
      inviteCode: code,
      ownerUserId: user.id,
      monthlyBudgetMmk: 850000,
      homeLat: 16.824,
      homeLng: 96.162,
    })
    .returning();

  const [momMember] = await db
    .insert(householdMembers)
    .values([
      {
        householdId: household.id,
        userId: user.id,
        name: user.displayName,
        role: 'Mom',
        availability: 'Available',
        avatarColor: '#0F766E',
      },
      {
        householdId: household.id,
        userId: null,
        name: 'Ko Ko (Partner)',
        role: 'Dad',
        availability: 'Working',
        avatarColor: '#B45309',
      },
      {
        householdId: household.id,
        userId: null,
        name: 'Thamee Lay',
        role: 'Child',
        availability: 'At School',
        avatarColor: '#7C3AED',
      },
    ])
    .returning();

  const today = new Date().toISOString().slice(0, 10);
  const nextWeek = new Date(Date.now() + 5 * 86400000).toISOString().slice(0, 10);

  await db.insert(householdTasks).values([
    {
      householdId: household.id,
      createdByUserId: user.id,
      title: 'Pack school lunch & water bottle (ထမင်းဘူးပြင်ရန်)',
      category: 'chore',
      assigneeMemberId: momMember.id,
      assigneeName: user.displayName,
      recurrence: 'school_days',
      estimatedMmk: 0,
      actualMmk: 0,
      isCompleted: false,
      dueDate: today,
    },
    {
      householdId: household.id,
      createdByUserId: user.id,
      title: 'Fresh morning vegetables & eggs (ဟင်းသီးဟင်းရွက်)',
      category: 'shopping',
      assigneeMemberId: momMember.id,
      assigneeName: user.displayName,
      recurrence: 'once',
      estimatedMmk: 8500,
      actualMmk: 0,
      isCompleted: false,
      dueDate: today,
    },
    {
      householdId: household.id,
      createdByUserId: user.id,
      title: 'Check inverter battery & evening water pump',
      category: 'chore',
      assigneeMemberId: null,
      assigneeName: 'Ko Ko (Partner)',
      recurrence: 'daily',
      estimatedMmk: 0,
      actualMmk: 0,
      isCompleted: false,
      dueDate: today,
    },
  ]);

  await db.insert(familyEvents).values([
    {
      householdId: household.id,
      title: 'EPC Electricity Meter Bill Due (မီတာခ)',
      eventType: 'utility_bill',
      eventDate: nextWeek,
      eventTime: '10:00',
      amountMmk: 28000,
      reminderNote: 'Pay via mobile banking before 4 PM',
      isDone: false,
    },
    {
      householdId: household.id,
      title: 'Pediatric Booster Checkup',
      eventType: 'vaccination',
      eventDate: nextWeek,
      eventTime: '09:30',
      amountMmk: 35000,
      reminderNote: 'Bring yellow immunization booklet',
      isDone: false,
    },
  ]);

  await db.insert(financeEntries).values([
    {
      householdId: household.id,
      createdByUserId: user.id,
      ledgerType: 'household',
      entryType: 'income',
      category: 'Monthly Household Fund',
      title: 'Monthly family budget allocation',
      amountMmk: 850000,
      entryDate: today,
    },
    {
      householdId: household.id,
      createdByUserId: user.id,
      ledgerType: 'household',
      entryType: 'expense',
      category: 'Food & Market',
      title: 'Rice bag (24 pyi) & cooking oil',
      amountMmk: 94000,
      entryDate: today,
    },
    {
      householdId: household.id,
      createdByUserId: user.id,
      ledgerType: 'business',
      entryType: 'income',
      category: 'Home Biz Order',
      title: 'Homemade Laphet & Crispy Beans (5 jars)',
      customerName: 'Daw Khin (Neighbor)',
      orderStatus: 'paid',
      amountMmk: 27500,
      entryDate: today,
    },
    {
      householdId: household.id,
      createdByUserId: user.id,
      ledgerType: 'business',
      entryType: 'expense',
      category: 'Ingredients Cost',
      title: 'Tea leaves, peanuts & glass jars',
      customerName: null,
      orderStatus: 'paid',
      amountMmk: 13500,
      entryDate: today,
    },
  ]);

  await db.insert(householdMessages).values({
    householdId: household.id,
    senderUserId: user.id,
    senderName: 'Eain Shin Ma Home',
    body: `Welcome! Share invite code ${code} with your family so they can sync chores, shopping, and Safe Map check-ins from their own phones.`,
    messageType: 'chat',
  });

  await db.insert(notifications).values({
    userId: user.id,
    householdId: household.id,
    title: 'Your private household space is ready',
    body: `Invite family members with code ${code}. All tasks, budgets, and trip check-ins stay private to your home.`,
    isRead: false,
  });

  return { household, member: momMember };
}
