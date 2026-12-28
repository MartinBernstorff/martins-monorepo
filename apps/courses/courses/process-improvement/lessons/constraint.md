---
title: The slowest step
requires: kinds
---
## Tuesday, 07:00

<Scenario role="You run the morning shift in a kitchen that makes school lunches. The vans leave at 11:00, and they will not wait.">
### 07:00 Situation
1,320 meals still have to be sealed and boxed. Every meal goes through the same three stations, in the same order.

| Station | Who | Meals per hour when running | Waiting in front of it |
| --- | --- | --- | --- |
| Fill trays | 4 people | 540 | Plenty of cooked food |
| Seal trays | Tomas, one machine | 360 | 220 filled trays |
| Box meals | 2 people | 600 | 15 sealed trays |

Tomas has a 30-minute break at 09:00. Nobody else on the shift has used the sealing machine, so it normally stands still while he is away.

The vans were serviced last week. Ada, a helper from the office, is free all morning and asks where you want her.
### Decide: Where do you send Ada?
- [ ] To the filling station, which has the most work left
  > Filling speeds up and the stack of filled trays spreads onto a second table. At 09:00 Tomas goes on break and the machine stops. At 11:00 there are still 60 unsealed meals, and the vans leave without them.
- [ ] To boxing, so finished meals reach the vans faster
  > The boxers now clear each sealed tray at once, then stand and wait for the next one. At 09:00 the machine stops for half an hour. At 11:00 you are 60 meals short.
- [x] To Tomas, to learn the machine and run it during his break
  > Tomas shows her while the machine keeps running. At 09:00 she takes over and it never stops. You are now on course to seal the last tray at about 10:40.
- [ ] To the phone, to find a second sealing machine to rent
  > She finds one after 40 minutes of calls. It can be delivered at 13:00, two hours after the vans have gone.
### 08:00 New information
You planned for Ada to cover the break, and the machine has run without a stop. 960 meals are still unsealed. Of those, 400 are filled and waiting, up from 220 an hour ago.

The filling team is proud of its pace. Their lead says: "We can be completely done by nine."

A food safety sheet on the wall says a filled tray must be sealed within 75 minutes.
### Decide: What do you tell the filling team?
- [x] Pause until about 120 trays are waiting, then match the machine
  > The stack shrinks over the next 47 minutes, then holds at about 20 minutes of work. The team uses the pause to pull out badly filled trays before they are sealed. The last tray is sealed at about 10:40.
- [ ] Keep going, because a large stack means the machine never runs dry
  > By about 08:17 the stack passes 450 trays, which is 75 minutes of sealing. Trays added after that go over the limit. You throw food away and fill those trays again.
- [ ] Stop until the stack is completely gone, then start again
  > The stack reaches zero while the team is still setting up again. The machine stands idle for ten minutes. You finish at about 10:50, with half of your safety margin gone.
### Debrief
Two cues mattered. Work piled up in front of sealing, and almost nothing waited after it. The rates confirmed it: sealing handles 360 meals an hour, and both other stations are faster.

So the kitchen can only deliver 360 meals an hour, whatever the others do. The 30-minute break was worth 180 meals. No extra effort at filling or boxing could win those back.

This is a **constrained line**: similar items take the same route through fixed capacity. Its output is set by the slowest step, also called the **constraint**.

The second decision was about the stack. Some waiting work protects the slowest step from running dry. More than that adds waiting, and here it spoiled food. The serviced vans had no bearing on either call.
</Scenario>

## What the kitchen showed

**Throughput** is the number of items finished per unit of time. In a constrained line, the throughput of the slowest step is the throughput of the whole line.

That gives you an order of work:

1. **Keep the slowest step busy on work that counts.** Cover its breaks, cut its stops, and remove faulty items before they reach it.
2. **Let the other steps follow its pace.** They need to keep it supplied. They do not need to be busy all the time.
3. **Add capacity there.** Buy the second machine or hire the extra person if the first two moves are not enough.
4. **Check whether the limit has moved.** Once the slowest step speeds up, another step may become the slowest.

This is the core of the **Theory of Constraints**, created by Eliyahu Goldratt. The cheap moves come first because adding capacity usually costs more and takes longer.

The small stack in front of the slowest step is a **buffer**: waiting work that keeps the step supplied when something upstream goes wrong. Size it to cover the usual interruptions.

The trap is speeding up any other step. It feels productive, because people there become visibly faster. The line does not deliver more.

Two cautions go beyond your notes:

- **A pile is a clue, not proof.** It can also come from a recent breakdown or from work arriving in large batches. Check that it persists, and compare it with the rates.
- **The slowest step is not always the one that takes longest per item.** Four machines working side by side can make a long step fast. Compare items per hour, not minutes per item.

Try the second caution on a research lab. Each sample goes through three steps:

| Step | Minutes per sample | Working side by side |
| --- | --- | --- |
| Thaw | 12 | 4 stations |
| Load | 5 | 1 technician |
| Read | 8 | 2 readers |

<Predict prompt="With a steady supply of samples, how many can this lab finish per hour at most?" answer="12" unit="samples per hour">
Thawing takes longest per sample, but four stations handle 4 × 60 / 12 = 20 per hour. Reading handles 2 × 60 / 8 = 15 per hour. Loading handles 60 / 5 = 12 per hour, so loading sets the limit. If loading became much faster, reading would limit the lab at 15 per hour.
</Predict>

## Ten days after the second spray booth

<Scenario role="You manage a workshop that makes doors to order. The owner wants your spending proposal by the end of today.">
### Monday Situation
Every door is cut, painted and then fitted with hinges and handles. Painting used to limit you to 8 doors a day. Ten working days ago you opened a second spray booth.

Output went up to 11 doors a day. The owner had hoped for 16.

| Step | Doors per day it can handle | Doors waiting in front |
| --- | --- | --- |
| Cutting | 15 | Timber in stock |
| Painting, two booths | 16 | 3 |
| Fitting, two people | 11 | 50 |

New orders arrive at about 13 doors a day. You are 64 doors behind.

The owner writes: "The booth clearly worked. Should we get a third?"

You watch the fitters for a day. They spend about 2 of their 8 hours finding and unpacking hinges and handles. The new booth is also much quieter than the old one.
### Decide: What do you propose?
- [ ] A third booth, since the second one raised output
  > The booth takes a month to install. Painted doors are already stacked along the wall, and output stays at 11 a day.
- [x] A helper who lays out a complete parts kit for each door
  > The fitters now spend the full day fitting. They go from 11 doors to between 14 and 15 a day. The stack of painted doors starts to shrink, and so does the backlog.
- [ ] Overtime at the saws, to get more doors into the system
  > More doors are cut, and painting works through as many as it can. The stack in front of fitting grows faster. Output stays at 11 a day.
### Eight weeks later New information
The backlog is gone. The workshop finishes 13 doors a day, and nothing much waits anywhere. The fitters often have nothing to do in the last hour of the day.

The owner has seen this and wants to know what to improve next. The office mentions that customers wait nine days for a price quote, and that several have gone elsewhere. Every door is made to the customer's own measurements.
### Decide: What do you suggest now?
- [ ] Hire a third fitter, because fitting is still the slowest step
  > The three fitters share the same 13 doors a day. Each has more idle time than before, and the wage bill goes up.
- [ ] Make doors ahead of orders so that nobody stands idle
  > The workshop is busy again. After two weeks you have a row of doors in guessed sizes, and few of them match an order.
- [x] Get quotes out faster
  > Quotes go out in two days. More customers say yes, orders rise, and the idle hour starts to fill up.
### Debrief
The second booth was a good purchase. It moved the limit, and the evidence moved with it: the pile now stood in front of fitting, not painting. A third booth would have repeated yesterday's answer.

The fitters also had hidden capacity. A quarter of their day went to unpacking. Winning that back was quicker than hiring, which is why you look for lost time at the slowest step before you buy more of it.

Eight weeks later the limit had moved again, this time out of the workshop. The line could make more than 14 doors a day, and customers ordered 13. When no step has a lasting pile and people have spare time, look at demand. This goes a little beyond your notes: the limit can be outside the process.

The idle hour looked like waste. In a constrained line, idle time away from the limit is normal. The quieter booth was pleasant and irrelevant.
</Scenario>

## Thursday, fourth floor

<Scenario role="You are the operations manager of a law office. The partners meet in one hour and want one recommendation.">
### 13:00 Situation
Clients complain that their matters take too long. A partner stops you in the corridor: "It's tax. Look at the pile on their desk. Hire another tax lawyer and we're done."

You check. Tax has 15 matters waiting, far more than anyone else. You also find the counts from the last four Thursdays.

| Specialist team | Week 1 | Week 2 | Week 3 | This week |
| --- | --- | --- | --- | --- |
| Contracts | 4 | 14 | 5 | 6 |
| Tax | 5 | 3 | 6 | 15 |
| Property | 13 | 5 | 4 | 3 |
| Employment | 4 | 6 | 13 | 4 |

The office has 60 open matters and closes about 10 a week. Some matters need only one team. Others go from contracts to tax and back again. New matters are opened the day they arrive, and nobody checks which teams they will need.

The office moved to this floor in spring.
### Decide: What do you recommend?
- [ ] Hire a tax lawyer to work through the pile
  > Recruiting takes three months. By then the tax pile has gone and property has the longest one. The new lawyer is often waiting for work while clients still complain.
- [ ] Give every team the same fixed number of matters per week
  > In some weeks a team gets matters it cannot finish without another team. In other weeks it is overloaded while a neighbour is short of work. The piles stay.
- [ ] Keep a steady stock of matters ready in front of tax
  > Tax never runs out of work. The total number of open matters rises, and clients in the other teams wait longer.
- [x] Cap open matters at 40 and sort new ones on arrival
  > For some weeks you open fewer matters than you close. Sorting shows that some need only one team, and a few should be referred elsewhere. Lawyers spend less time picking up half-forgotten files, and open matters start to move faster.
### Debrief
One snapshot looked exactly like the kitchen: a big pile in front of one team. The history told a different story. The longest pile was in property, then contracts, then employment, then tax. No team was the lasting limit.

The routes explained why. Matters take different paths between specialists, so the queue moves as the mix of cases changes. This is **casework**, and there you limit open cases, sort them on arrival, and train specialists to cover for each other.

The numbers show why open matters are the lever. With 60 open and 10 closed a week, a matter stays open for about 60 / 10 = 6 weeks on average. With 40 open and the same closing rate, it is about 4 weeks.

One caution goes beyond your notes. A cap can hide the waiting in an intake list outside the door. Count that list too, tell clients about it honestly, and let matters with legal deadlines go first. The real gain comes from less switching, better sorting and taking on only what you can finish.

If tax had held the longest pile in all four weeks, the partner's proposal would have deserved a serious look. The move in spring told you nothing.
</Scenario>

## Which question do you ask first?

Before you look for the slowest step, check that the process has one. Ask three things:

- Are the items similar?
- Do they take the same route?
- Is the capacity fixed, with the pile staying in the same place?

If all three hold, the slowest step is where the next improvement goes. If not, a different kind of process needs a different fix.

<Classify prompt="Where would looking for the one slowest step be the right first move?">
### Look for the slowest step
- A laundry where all hotel sheets go through washers, one dryer and folding, and wet sheets always wait at the dryer
- A print shop where every book is printed, bound and trimmed, and the binder is behind every day
- A passport office back room where every application passes the same three desks, and the second desk always has a backlog
### Start somewhere else
- A museum preparing one exhibition, with loans, building work and signs that depend on each other
- A walk-in clinic that is calm most of the day and overwhelmed from 08:00 to 10:00
- A team looking for a glue that works under water, with no idea yet which kind will do it
- A software build that rents as many cloud machines as it needs, but often has to be run again
- A repair shop where each instrument needs a different mix of three specialists
</Classify>

The museum is a project, so look at its longest chain of dependent tasks. The clinic is a service queue, so look at its peak. The glue is discovery, so look at how cheaply you can test. The software build is an on-demand pipeline, so look at its slowest path and its reruns. The repair shop is casework.

<Recall prompt="You have found the slowest step in a constrained line. What do you do, in which order, and what is the trap?">
First keep the slowest step busy on work that counts: cut its stops, keep a modest buffer in front of it, and remove faulty items before they reach it. Let the other steps follow its pace. Then add capacity there if you still need more. Finally, check whether the limit has moved, possibly to demand. The trap is speeding up any other step, which does not raise the output of the line.
</Recall>

## The scanner on the ground floor

<Scenario role="You coordinate a hospital scanning department. Outpatients wait weeks for a routine scan, and you may test one change starting Monday.">
### Friday Situation
All these patients have booked times and follow the same route: check-in, scan, report. The scanner runs 9 hours a day.

| Step | Patients per day it can handle | Typical wait before it |
| --- | --- | --- |
| Check-in | 40 | 5 minutes |
| Scan | 12 | Weeks for a booking |
| Report by a doctor | 20 | Less than a day |

You stand by the scanner for a morning. Each scan takes 30 minutes. Then the room is taken for another 15 minutes while the next patient answers safety questions, changes and has a needle placed.

There is an unused side room next door. The nurse who prepares patients says she could work there just as well. The waiting area was repainted this year, and patients like it.
### Decide: What do you test on Monday?
- [ ] Digital check-in, so patients start their visit faster
  > The five-minute wait disappears. Patients sit in the waiting area a little longer instead. The scanner still handles 12 a day.
- [ ] Faster reports, so doctors get their answers sooner
  > Each report arrives a few hours earlier, which the doctors appreciate. The wait for a booking stays the same.
- [ ] Shorter scans, by skipping some of the images
  > A few more patients fit in each day. Then doctors start sending people back because the images do not answer their question, and those repeat scans take up the new slots.
- [x] Preparing the next patient in the side room during each scan
  > The gap between scans falls from 15 minutes to 5. The scanner now fits 15 patients a day instead of 12, with the same machine and the same opening hours.
### Debrief
The scanner is the limit: 12 patients a day, with check-in and reports far above that. The useful cue was what filled its time. The room was in use all day, but for a third of it nobody was being scanned.

Check the arithmetic. The day has 540 minutes. At 45 minutes per patient, that gives 12. At 35 minutes per patient, it gives 15, with 15 minutes left over.

Preparation did not get faster. It moved off the slowest step, which is often the cheapest improvement you can find.

Shorter scans did target the right step, and that made them tempting. But a scan that has to be repeated is not work that counts. The line gets credit only for finished, usable results.

Next, check whether the limit has moved. Reporting can handle 20 a day, so at 15 the scanner is still the limit. If the booking wait is still too long, a longer day or a second scanner is now a fair question.

When you walk into a slow process, ask in this order: What kind is it? Where is the lasting limit? What is wasting its time?
</Scenario>

<Next>
- buffer-sizing: Sizing the buffer | How much waiting work is enough?
  - variation: Variation and queues | Why do queues explode when everyone is busy?
    - spare-capacity: The value of slack | When is idle time worth paying for?
      - resilient-systems: Designing for bad days | How do you build a system that bends, not breaks?
- casework: Taming casework | How many cases should be open at once?
  - little: Items, rate and time | How can you predict waiting time from a count?
    - delay: The cost of delay | Which case should go first?
- path: The longest chain | Which delay really moves the end date?
  - discovery: Cheap tests first | What should you try when the answer is unknown?
    - value-of-information: The value of information | When is a test worth its price?
</Next>
