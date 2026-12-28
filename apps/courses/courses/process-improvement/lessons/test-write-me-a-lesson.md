---
title: Test write me a lesson
requires: kinds, little
---

## Monday, 09:10

<Scenario role="You are three days into a small consulting job at a law office. The managing partner wants one finding from you by noon.">
### 09:10 Situation
The contracts team checks and signs off sales contracts for one large client. The client says it takes "about three weeks" to get a contract back. The managing partner disagrees and points to the team's tracker.

- Tracker: average time per contract, 5 working days.
- Contracts finished in the last 20 working days: 80.
- Contracts open this morning: 60. Four weeks ago it was 58.
- The team moved to a new floor in the spring.

The partner writes: "The client is exaggerating. Can you confirm our 5 days, so I can close this?"

### Decide: What do you do before noon?
- [ ] Confirm the 5 days. It is recorded data, and the client's figure is only an impression.
  > The partner forwards your note. The client replies with twelve contracts, showing the dates they were sent and returned. Most took close to three weeks. The partner asks you how you missed it.
- [ ] Start timing the next ten contracts from arrival to signature.
  > The method is sound, but by noon none of the ten has finished. You have nothing to show and the partner sends the 5 days anyway.
- [x] Ask when the tracker's clock starts, and count open contracts by stage.
  > A paralegal answers in two minutes: "It starts when a lawyer is assigned." She prints the list, and you sort it into three piles.
- [ ] Report roughly 10 days, as a fair middle between the two claims.
  > The partner asks where the 10 comes from. You can't point to a single contract or count that supports it.

### 10:30 New information
The count by stage, with 4 contracts finishing per working day:

| Stage | Open now |
|---|---|
| Waiting for a lawyer to be assigned | 38 |
| With a lawyer | 20 |
| Waiting for signature | 2 |
| Total | 60 |

The partner reads it over your shoulder. "Then let's assign every contract the day it arrives. Problem solved?"

### Decide: What do you tell the partner?
- [ ] Yes. Assign on arrival, so that nothing sits unassigned.
  > The 38 contracts move to the lawyers' desks. The team still finishes 4 a day. The tracker now climbs towards 14.5 days, and the client still waits three weeks.
- [x] Both figures are right. Most of the client's wait comes before a lawyer is assigned.
  > The partner goes quiet, then asks why contracts wait there. That is the question worth the next two days.
- [ ] The lawyers take 15 days per contract, so review has to get faster.
  > The lawyers show their own records: 5 days each. They stop trusting your numbers, and you need their help this week.

### Debrief
The cue that mattered was a pair of plain counts: 60 open, and 80 finished in 20 days, which is 4 a day. 60 / 4 = 15 working days, or three weeks. You could test both claims without timing one contract.

This is **Little's law**: work in progress = throughput × lead time. It works stage by stage too:

- Before assignment: 38 / 4 = 9.5 days
- With a lawyer: 20 / 4 = 5 days
- Signature: 2 / 4 = 0.5 days

The total is 15. The tracker was accurate, but it started its clock late. An expert who sees two sincere numbers that disagree first asks where each one starts and stops.

Assigning on arrival fails because it moves the waiting without raising the number finished per day. The move to a new floor was true and irrelevant.
</Scenario>

## Two checks before any fix

You already know the two tools this lesson builds on. Here you use them together, as a first look at a process you have never seen.

### Check 1: do the numbers fit?

- **Work in progress (WIP)** is the average number of items started but not finished.
- **Throughput** is how many finish per unit of time.
- **Lead time** is how long one item takes from start to finish, waiting included.

Know two and you have the third. Then compare it with what people told you. A gap often means waiting that nobody measured, or a clock that starts late.

The check needs three conditions: the process is **stable** (about as much finishes as starts), all measures share the **same boundaries**, and they use the **same units**. The result is an average. It says nothing about the unluckiest item.

### Check 2: what holds this kind of process back?

The numbers show that items wait. They don't tell you which fix will work. That depends on the kind of process.

| Kind | What limits it |
|---|---|
| Discovery | How fast you learn |
| Project | The longest chain of dependent tasks |
| Casework | Queues that move between specialists |
| Constrained line | One step |
| On-demand pipeline | The slowest path, plus reruns |
| Service queue | Peaks in demand against capacity |

These six are a teaching synthesis, not an industry standard. Many real processes chain several kinds together, so split them where the kind changes.

<Predict prompt="A permit office says a permit takes 3 working days. It finishes 12 a day, and the pile has been steady for months. You count 84 open permits. How many more are open than the 3-day claim can explain?" answer="48" unit="permits">
If permits really took 3 days, about 12 × 3 = 36 would be open. You counted 84, so 84 − 36 = 48 are unexplained. The average lead time is 84 / 12 = 7 days. Your next question is where those 48 sit, and whether the office's clock is running for them.
</Predict>

## Wednesday, 07:30

<Scenario role="You are advising the owner of a furniture workshop. He sets the week's plan at 08:00.">
### 07:30 Situation
The workshop makes chairs to order. About 6 orders arrive per day, and each is cut the day it arrives. Half-built chairs fill the floor. Some get scratched, and some customers change the colour after the wood is already cut.

| Step | Can handle per day |
|---|---|
| Cutting | 10 |
| Assembly | 9 |
| Spraying (one booth) | 6 |
| Packing | 14 |

- Chairs open on the floor: 48, steady for two months.
- Chairs finished per day: 6.
- With no waiting at all, a chair would need 2 days, drying included.
- The workshop has just changed its wood supplier. Quality is the same.

The owner wants less clutter and less damage without losing output. He says: "Assembly has idle hours. That bothers me."

### Decide: What goes in this week's plan?
- [ ] Approve overtime in assembly, so more chairs get finished.
  > Assembly now handles 12 a day when there is wood to work on. The chairs stop in front of the booth, which still sprays 6. The floor is just as full and wages are up.
- [x] Hold new orders back until 24 chairs are open, then start one for each one finished.
  > Four days later the floor is half empty. The booth never runs out of chairs and output stays at 6 a day. Assembly is idle more often, and the owner has to get used to it.
- [ ] Allow only 6 open chairs, to clear the floor as far as possible.
  > The floor looks wonderful. But 6 chairs that each need 2 days can give at most 3 finished per day. The booth stands empty for hours and orders pile up.
- [ ] Start extra chairs for stock, to use the idle assembly hours.
  > The floor climbs to 60 open chairs. The booth still finishes 6 a day, so a chair now spends 10 days there. Scratches increase.

### Two weeks later: new information
The floor holds 24 chairs and output is 6 a day. A chair now spends 4 days on the floor, down from 8. Orders still arrive at about 6 a day, and 24 of them are waiting in the order book.

The owner is delighted. "I'm putting it on the website: your chair in 4 days."

### Decide: What do you say?
- [ ] Go ahead. The time has been halved, and the count confirms it.
  > The first customers call on day 5. Their chairs haven't been cut yet.
- [ ] Release the 24 waiting orders now, so that customers see progress.
  > The floor is back at 48 chairs and 8 days. The scratches return within the week.
- [x] Not yet. Counted from the order, a customer still waits about 8 days.
  > He is disappointed, then practical: "So what would shorten it for them?" Now you can talk about the booth.

### Debrief
The table held the first cue. Every step can do more than 6 a day except the booth, so this is a **constrained line**. Once the booth is always busy, extra open chairs only add waiting.

A limit on open work cut the time on the floor from 48 / 6 = 8 days to 24 / 6 = 4. The limit can also be too low. At 6 a day and 2 days of unavoidable time, you need at least 12 chairs open. Real work varies, so you want some margin above that.

The second cue was the order book. Measured from the order, 24 + 24 = 48 are still waiting or in work, and 48 / 6 = 8 days. The boundary moved, not the customer's wait. The gains are real but different: less damage, less clutter, and colours that can change until cutting starts.

To shorten the customer's wait, the booth must finish more than arrives for a while. At 7 a day against 6 arriving, the total falls by 1 a day, so removing 24 takes 24 working days.
</Scenario>

## Thursday, 14:05

<Scenario role="You are helping a software team whose head of engineering has a budget meeting at 15:00. She wants one change to announce.">
### 14:05 Situation
Every code change goes through an automatic set of checks before release. Developers complain that it takes too long. The head of engineering shows you the screen: 40 changes in the checks at the same moment.

"There's our problem," she says. "Far too much open at once. I want a limit of 10."

You ask for details and get this:

- During the day, about 80 changes per hour enter, and about 80 finish.
- A change takes 30 minutes from start to finish.
- Machines are rented by the minute. Each job gets its own machine within 5 seconds, at any hour.
- The machine bill rose 4% last quarter.

| Job | Minutes | Can start when |
|---|---|---|
| Build | 6 | At once |
| Style check | 2 | Build is done |
| Unit tests | 5 | Build is done |
| Security scan | 8 | Build is done |
| Integration tests | 21 | Build is done |
| Package | 3 | All of the above are done |

The integration tests are three independent sections of about 7 minutes each, run one after another.

### Decide: What should she announce?
- [ ] A limit of 10 changes in the checks at once.
  > Each change still needs 30 minutes, so 10 places finish 20 an hour while 80 arrive. The line outside grows by about 60 an hour. The limit is removed before the end of the day.
- [ ] A larger allowance of machines, so that more jobs can run at once.
  > Nothing changes. No job was waiting for a machine.
- [ ] A project to cut the unit tests from 5 minutes to 1.
  > The team does it well. A change still takes 30 minutes, because packaging still waits for the integration tests.
- [x] Run the three integration sections side by side.
  > The integration tests now take about 7 minutes. A change gets through in about 17 minutes, and the count on the screen drops to around 23 without any limit.

### Debrief
This looked like the furniture workshop: a lot of open work and a long wait. The cue that separates them is the 5 seconds. Nothing queues here, so there is no waiting for a limit to remove.

The numbers do fit: 80 per hour × 0.5 hours = 40 open. That count is healthy. It is what 80 changes an hour look like when each takes half an hour.

This is an **on-demand pipeline**. Its limit is the slowest path: 6 + 21 + 3 = 30 minutes. After the split, the security scan is the longest middle job, so the path is 6 + 8 + 3 = 17 minutes. More work on the integration tests would now gain nothing.

Little's law tells you the three numbers belong together. It doesn't tell you which one to push. If this team owned four fixed machines, jobs would queue, and a limit could be a sensible proposal.
</Scenario>

## Without looking

<Recall prompt="Write Little's law and its three conditions. Then explain why a high count of open work is a problem in the workshop but not in the software checks.">
WIP = throughput × lead time. The process must be stable, and the measures must share the same boundaries and the same units.

In the workshop, one booth set the pace. Open chairs beyond what kept it busy were only waiting. In the software checks, every job got a machine at once. The open changes were being worked on, and the slowest path set the time.
</Recall>

<Order prompt="Put a first look at an unfamiliar process in order.">
1. Agree where the process starts and where it stops
2. Count what is open and what finished, between those two points
3. Check that the open count was about the same at the start of the period
4. Divide to get the average lead time, and compare it with what people say
5. Find the stage where the unexplained time sits, and name what limits it
6. Propose a fix aimed at that limit
</Order>

### Try it on your own work

Pick a real process near you. Guess its lead time in weeks and write the guess down. Then count what is open now and what finished last week, and divide. One week is a small sample, so use four if you can.

If your guess and the result differ, look at boundaries first. Where does your own mental clock start?

## Tuesday, 16:20

<Scenario role="You are advising a hospital's outpatient clinic. A letter for new patients goes to the printer at 17:00 and will be used for the next three months.">
### 16:20 Situation
The clinic manager needs one sentence for the letter: how long a patient should expect to wait for a first appointment. She has done the sum herself.

"300 patients on the list, and we see 50 a week. That's 6 weeks. Can you check my arithmetic?"

The arithmetic is right. You ask for the list's history.

| Weeks ago | Patients on the list |
|---|---|
| 8 | 140 |
| 6 | 180 |
| 4 | 220 |
| 2 | 260 |
| Now | 300 |

- Urgent patients are seen first.
- The waiting room was repainted last month.

### Decide: What do you advise for the letter?
- [ ] Print 6 weeks. The counts are fresh and the sum is correct.
  > For a few days it is roughly right. Two months later, patients holding the letter are waiting more than nine weeks and the phones don't stop.
- [ ] Print 8 weeks, to leave some margin.
  > The margin lasts about five weeks. After that the letter is wrong again, and nobody is watching for it.
- [x] Print no fixed number. Say where to find the current wait, and raise the growing list today.
  > The manager isn't happy about a letter without a number. But she looks at the table again and asks: "How long has it been doing that?"

### 16:45 New information
She finds the cause. A neighbouring clinic closed eight weeks ago. Referrals went from 50 a week to 70, while the clinic still has 50 appointments a week.

The hospital director can give her ten minutes tomorrow.

### Decide: What should she ask for?
- [x] A way to close the gap of 20 a week, then extra sessions to clear the list.
  > The director asks which is cheaper, more weekly appointments or fewer referrals that need one. It is a hard conversation about the right thing.
- [ ] A cap on the list at 150. Further referrals go back to the family doctors.
  > The list looks healthy within weeks. The patients now wait at their doctors' practices, where the hospital doesn't count them.
- [ ] Funding for weekend sessions to see 160 extra patients, bringing the list back to 140.
  > The sessions go well and everyone is thanked. The list grows by 20 a week again, and eight weeks later it stands at 300.

### Debrief
The numbers invited you to divide, just as in the law office. The difference was in the history. There, 58 had become 60. Here, 140 had become 300. The process is not stable, so the formula can't give you a reliable lead time.

The next point goes beyond the sources. 300 / 50 does have a narrow meaning: a patient who joins today would wait about 6 weeks, if patients were seen in strict order and the clinic kept to 50 a week. It is not the average wait of patients seen recently, which would be shorter. Urgent patients go first, so a routine patient would wait longer. Each week adds another 20 / 50 = 0.4 weeks. After twelve more weeks the list would be 540, and the same sum gives 10.8.

An expert sees a growing pile and stops asking "how long does it take?" The better question is "how much more arrives than leaves?" Extra sessions remove a backlog once. Only closing the gap stops it from coming back.

Across the four cases, the same few counts led to four different findings: a clock that started late, one slow step, a slowest path, and a gap between arrivals and capacity. Finding out which one you are looking at is the core of a first diagnostic.
</Scenario>

<Next>
- interview-evidence: Interviews as evidence | When do people misjudge their own work?
  - walk-the-floor: Go and watch | What does watching show that data hides?
    - price-a-diagnostic: Price a diagnostic | What is a first diagnostic worth to a client?
      - consulting-practice: Build a consulting practice | Could you make a living from this?
- backlog-recovery: Clearing a backlog | When is a backlog really gone?
  - shaping-demand: Shaping demand | Can less work arrive without harm?
    - court-backlog: Clear a court backlog | How would you clear a nation's waiting cases?
- simulate-a-process: Simulate a process | Can a toy model settle an argument?
  - test-the-model: Test your model | When should you distrust a simulation?
</Next>
