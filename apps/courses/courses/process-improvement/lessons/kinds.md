---
title: Six kinds of process
requires:
---
## Monday roster, blood test clinic

<Scenario role="You run the walk-in blood test clinic at a hospital. Next week's roster is due at noon. You have 32 nurse-hours a day, and the ward can lend or take back nurses in blocks of two hours.">
### 11:20 Situation
Patients complain about waiting. The clinic is open from 08:00 to 16:00 with four nurses all day. A blood test takes 10 minutes, so each nurse sees 6 patients an hour and the team sees 24.

This is a typical day:

| Hour starting | Patients arriving | Still waiting at end of hour |
| --- | --- | --- |
| 08:00 | 40 | 16 |
| 09:00 | 34 | 26 |
| 10:00 | 16 | 18 |
| 11:00 | 12 | 6 |
| 12:00 | 10 | 0 |
| 13:00 | 12 | 0 |
| 14:00 | 10 | 0 |
| 15:00 | 10 | 0 |

That is 144 patients a day. The team could see 192.

A colleague writes: "We are only 75% busy. I don't see how we can be short of staff. Also, the waiting room chairs are being replaced on Wednesday."
### Decide: What do you put in the roster?
- [ ] Add a fifth nurse all day and ask finance to cover the extra 8 hours
  > Finance agrees for one month. The team now sees 30 patients an hour. At 10:00 there are 14 people waiting instead of 26, so the wait is about 28 minutes. All afternoon, five nurses share 10 to 12 patients an hour. Finance asks why.
- [ ] Keep the roster and pre-print the labels, which cuts each test to 9 minutes
  > The nurses like it. The team now sees almost 27 patients an hour. At 10:00 about 21 people are still waiting, and the last of them waits about 45 minutes. The afternoon is even quieter than before.
- [x] Six nurses until 10:00, four until 12:00, three after that
  > It adds up to the same 32 hours. Six nurses see 36 patients an hour. About 4 people are waiting at 09:00 and 2 at 10:00. The afternoon team of three can see 18 an hour and gets at most 12.
- [ ] Keep the roster, since 75% busy shows there is enough capacity
  > On Monday at 10:00 there are 26 people waiting. The last of them waits about 65 minutes. By 13:00 the room is empty and two nurses are tidying a cupboard.
### Debrief
The cue was the arrivals column. Patients come when they choose, and most of them choose the morning. The 75% is true, but it averages a crowded morning with an empty afternoon. A free nurse at 14:00 cannot help someone who was waiting at 09:30.

An expert compares demand and capacity **hour by hour**, not per day. Then the change is clear: move capacity to the peak. The fifth nurse and the faster test both helped a little, but they spread the help over the whole day.

This kind of process is a **service queue**: items arrive when they choose and wait to be served. What limits it is peaks in demand. The trap is staffing to average demand.

The table assumes that patients arrive evenly within each hour. Real arrivals are lumpier, so some waiting remains even when capacity matches demand. That is why the notes also say to keep some capacity spare.
</Scenario>

## Which kind is it?

The roster change worked because of the *kind* of process the clinic is. The same change would do little for an office move or a research lab. A **process type** tells you what limits the work, and so which change can help.

First ask what you want to improve. It may be **throughput** (items finished per hour or week), **latency** (time from start to finish for one item), resource usage or error rate. Then ask these questions in order:

1. **Can you describe the result before you start?** If not, it is **discovery**.
2. **Is it one-off work made of many dependent tasks?** Then it is a **project**.
3. **Does each item take its own route between specialists?** Then it is **casework**.
4. **Do similar items take the same route?** Then look at arrivals and capacity:
   - Items arrive when they choose and wait to be served: **service queue**.
   - Capacity is fixed: **constrained line**.
   - Capacity is added when needed: **on-demand pipeline**.

| Type | What limits it |
| --- | --- |
| Discovery | How fast you learn |
| Project | The longest chain of dependent tasks |
| Casework | Queues that move between specialists |
| Constrained line | The slowest step |
| On-demand pipeline | The slowest path from start to end, plus reruns |
| Service queue | Peaks in demand |

One point goes beyond the notes: real workplaces mix types. A hospital has a service queue at the front door and casework behind it. Classify the part that is slow, not the whole organisation.

<Classify prompt="Sort each piece of work by its process type. Look at the structure, not the industry.">
### Discovery
- Searching for a drink flavour that nobody can describe yet
### Project
- Moving a law office to a new building, once
### Casework
- Insurance claims that visit different experts depending on the damage
### Constrained line
- Identical chairs going through sawing, gluing and one paint booth
### On-demand pipeline
- Video clips going through the same four steps on computers rented by the minute
### Service queue
- Passengers turning up at passport control
</Classify>

## The repair workshop, 09:00

<Scenario role="You manage a workshop that repairs musical instruments. It has three specialists: woodwork, electronics and finishing. The owner will pay for one change and wants your answer by noon.">
### 09:00 Situation
There are 24 open repairs. Three are on the benches and 21 are waiting:

| Bench | Waiting this morning |
| --- | --- |
| Woodwork | 14 |
| Electronics | 3 |
| Finishing | 4 |

About 6 new repairs come in each week, and about 6 are finished. An average repair takes four weeks. Customers are unhappy about that.

The owner says: "Woodwork is drowning. I know a good woodworker who can start Monday, but she needs a yes by noon."

Three job tickets hang by the door:
- Violin, cracked top: woodwork, then finishing
- Amplifier, no sound: electronics
- Electric guitar, broken neck: electronics, woodwork, finishing

The finishing room got a new air filter last week.
### Decide: What do you do first?
- [ ] Say yes to the woodworker before she takes another job
  > She starts on Monday and the woodwork pile shrinks quickly. Two weeks later she has little to do, and 12 instruments are waiting for finishing. The average repair still takes nearly four weeks.
- [x] Spend an hour looking up the piles from earlier weeks
  > The old bench lists are in a drawer. You have an answer by 10:15, well before noon.
- [ ] Ask reception to book the same number of jobs for every bench each week
  > Reception tries. An amplifier needs one bench and a guitar needs three, and some faults only show once the instrument is open. By Thursday the plan no longer matches the work.
### 10:15 The old lists

| Waiting at | Four weeks ago | Two weeks ago | Today |
| --- | --- | --- | --- |
| Woodwork | 4 | 5 | 14 |
| Electronics | 13 | 4 | 3 |
| Finishing | 4 | 12 | 4 |

The staff were the same in all three weeks. The electronics specialist mentions that he used to do simple finishing work and would not mind doing it again.
### Decide: What do you recommend to the owner?
- [x] Allow 12 open repairs, sort jobs at the counter, and train people to cover each other
  > You stop taking in instruments for two weeks while the number falls from 24 to 12. New customers keep their instrument at home and get a date. Once a repair is inside, it takes about two weeks instead of four. When finishing piles up, electronics helps out.
- [ ] Hire the woodworker, since woodwork has the longest queue today
  > She clears the pile. Then a run of amplifiers comes in and the queue moves to electronics, where she cannot help.
- [ ] Set one steady weekly pace that every bench must keep
  > In a week with many violins, electronics waits for work while woodwork falls behind. The next week it is the other way round. The pace fits no actual week.
### Debrief
This morning looked like a process with one slowest step. The obvious move was to add capacity there. Two cues spoke against it: the tickets showed **different routes**, and the old lists showed that **the queue moves** while the staff stay the same.

This is **casework**. The limit moves as the mix of cases changes, so strengthening one bench only helps in some weeks. The notes suggest three moves: limit open cases, sort cases on arrival, and train specialists to cover each other. The trap is balancing everything to one steady pace.

The arithmetic: average time inside is open repairs divided by repairs finished per week. 24 / 6 is four weeks, and 12 / 6 is two weeks.

A caution that goes beyond the notes: the limit alone shortens the time *inside*. At first, the other customers wait at home instead. The total wait only shrinks when more repairs are finished each week than come in. Sorting and covering for each other can bring that about.
</Scenario>

## Fifteen working days to opening night

<Scenario role="You coordinate a new museum exhibition. It must open after 15 working days. You have the budget for one change now and a small reserve for later.">
### Day 0 Situation
The plan on the wall:

| Task | Days | Can start after |
| --- | --- | --- |
| Repair the floor | 5 | Now |
| Lay power cables | 4 | Floor |
| Hang the lights | 3 | Cables |
| Install the objects | 4 | Lights, and delivery of the display cases |
| Print the labels | 8 | Now |
| Mount the labels | 1 | Objects and printing |

The display cases arrive at the end of day 10.

The designer writes: "Printing takes EIGHT days. It is the longest job on the list. Can we please pay for express?" The café has not chosen its menu yet.
### Decide: Where do you spend the money?
- [ ] Pay for express printing, which takes 3 days instead of 8
  > The labels arrive on day 3 and sit in a box. The objects are not in place until day 16. The labels are mounted on day 17, two days late.
- [ ] Bring in more people to mount the labels in half a day
  > The mounting goes faster. The exhibition is ready halfway through day 17, still too late.
- [x] Bring in a second cable crew, so cabling takes 2 days instead of 4
  > Cables are now planned to finish on day 7, lights on day 10, objects on day 14 and labels on day 15. It fits, with no days to spare.
### Day 4 A message from the supplier
"Sorry, your display cases will arrive at the end of day 13, not day 10."

The floor is on schedule. The second cable crew is booked. You can use the reserve for one thing.
### Decide: What do you use the reserve for?
- [ ] Hang the lights in 2 days instead of 3
  > The lights are up on day 9. The room is beautifully lit and empty until day 13. The labels are mounted on day 18.
- [x] Rent cases from the city museum, delivered at the end of day 10
  > The cases arrive just as the lights are finished. The objects are in place on day 14 and the labels on day 15. You open on time.
- [ ] Hire a second team to install the objects in 2 days instead of 4
  > The team starts when the cases arrive and finishes on day 15. The labels go up on day 16. You miss the opening by one day.
### Debrief
This is a **project**: one-off work made of many dependent tasks. What limits it is the longest chain of dependent tasks, called the **critical path**.

At first the chain was floor, cables, lights, objects, labels: 5 + 4 + 3 + 4 + 1 = 17 days. Printing was the longest single *task*, but its chain was only 8 + 1 = 9 days. Speeding up a task that is not on the critical path is the trap.

Then the path **moved**. With late cases, the longest chain was 13 days of waiting, 4 for objects and 1 for labels: 18 days. The lights had mattered on day 0 and no longer did on day 4. After every change or delay, work out the longest chain again.
</Scenario>

## Two that look alike

In the workshop, each item had its own route. Now take similar items that all follow the **same** route. Two types fit that description, and they need different changes.

In a **constrained line**, capacity is fixed. The slowest step sets the pace for everything, and speeding up any other step is the trap. The notes give this order:

1. Keep the slowest step busy on work that counts. A small **buffer**, meaning work waiting in front of it, stops it from running dry.
2. Add capacity there.
3. Check whether the limit has moved.

The first step comes first because it is often cheap. An oven that stands empty during lunch is capacity you already pay for.

<Predict prompt="A kitchen makes ready meals on one line. Prep can handle 90 meals an hour, the single oven 40, and packing 60. There are always enough orders. The kitchen adds a second, identical oven. How many meals an hour can the line now finish?" answer="60" unit="meals per hour">
Before the change, the oven limited the line to 40. Two ovens can handle 80, but packing can only handle 60. The limit has moved from the oven to packing. A third oven would add nothing.
</Predict>

In an **on-demand pipeline**, capacity is added when needed. Imagine a film studio that renders scenes on rented computers. If more scenes come in, it rents more computers, so scenes do not have to queue for a machine. What remains is the slowest path from start to end, plus reruns when something fails.

The notes say to optimise the duration of the slowest path × the average number of runs. If the path takes 40 minutes and a scene needs 1.5 runs on average, that is 60 minutes. Fix the flaky step so that it needs 1.1 runs, and it is 44 minutes. This simple sum assumes that each rerun repeats the whole path.

The trap here is maximising how busy the machines are. An idle rented computer can be switched off. A person waiting for the result cannot.

## Thursday, 16:00, the coatings lab

<Scenario role="You lead a small team looking for a coating that protects sensors in sea water. You have 12,000 euros for the next round and must submit the plan today.">
### 16:00 Situation
You have ten candidate coatings. Nobody knows which one will work, or whether any will. A coating must pass both tests:

| Test | Cost per coating | Typically rejects | Current order |
| --- | --- | --- | --- |
| Ageing in salt water | 2,000 euros | 5 in 10 | First |
| Peel test | 50 euros | 6 in 10 | Second |

Either test can be done first, and the peel test leaves enough material for ageing.

The director writes: "The last round felt chaotic. I would like one fixed procedure, with the same steps in the same order every time." The lab next door has just been repainted.
### Decide: What plan do you submit?
- [ ] Write down the current steps as the fixed procedure and follow it
  > The plan looks tidy. The money covers at most six ageing tests, so at least four coatings are never tested. Some that pass ageing then turn out to peel off, which a 50 euro test could have shown.
- [x] Peel test all ten, then age the ones that pass
  > The peel tests cost 500 euros. About four coatings pass, and ageing them costs about 8,000. All ten get a verdict for about 8,500 euros, and there is money left for what you learn.
- [ ] Rent a second ageing chamber so that more tests run at once
  > Results come in sooner. Each ageing test still costs 2,000 euros, and now there is rent to pay too. The money runs out before all ten are tested.
- [ ] Let the team pick the three most promising coatings and age those
  > It costs 6,000 euros. Two of the three survive ageing, and then both fail the peel test. You know little about the other seven.
### Debrief
The cue was that **nobody could describe the result in advance**. This is **discovery**, and what limits it is how fast you learn. So look at what each test costs and what it tells you.

The peel test is much cheaper and rejects at least as many candidates. The current order would cost about 20,250 euros for all ten: 10 × 2,000, plus 5 × 50. Reversed, it costs about 8,500. The notes give two moves: make tests cheaper or better, and move the cheaper or better tests earlier.

The director's wish is reasonable, and it would suit a line that makes the same thing every day. In discovery, standardising the steps and their order is the trap, because the best next test depends on what you just learned.

Two points go beyond the notes. It does help to standardise *how* each test is carried out, so that results can be compared. And a cheap test only belongs first if you can trust it. If it rejects good candidates, you lose them without noticing.
</Scenario>

You have now seen all six types. Try to put the method into your own words.

<Recall prompt="You walk into a slow process you have never seen before. Which questions do you ask to find out what kind it is, and why does the kind matter?">
First ask what should improve: throughput, latency, resource usage or error rate. Then:

- Can the result be described before you start? If not, it is discovery.
- Is it one-off work made of dependent tasks? Then it is a project.
- Does each item take its own route between specialists? Then it is casework.
- Do similar items take the same route? If they arrive when they choose and wait to be served, it is a service queue. If capacity is fixed, it is a constrained line. If capacity is added when needed, it is an on-demand pipeline.

The kind matters because each type has a different limit. A change that helps one type can do nothing for another. Check over time, not just today: a long queue in one place may have moved by next week.
</Recall>

<Next>
- service-queue: Service queues | Why do queues form when there is spare capacity?
  - variation: Uneven arrivals | Why does waiting explode when everyone is busy?
    - shared-queues: Shared queues | When does one line beat many separate lines?
      - hospital-flow: Flow through a hospital | How do you fix an emergency room from the ward side?
- casework: Casework | How do you speed up work that never repeats?
  - limits: Work in progress | What does each open case really cost?
    - triage: Sorting on arrival | Which case should go first, and who decides?
- discovery: Discovery | How do you speed up work with an unknown result?
  - value-of-information: Value of information | How much is a test worth before you run it?
    - experiment-portfolio: A portfolio of bets | How do you spread a budget over uncertain ideas?
      - research-programme: Run a research programme | How do you lead a team towards an unknown answer?
- path: The critical path | Which delays matter, and which can you ignore?
</Next>
