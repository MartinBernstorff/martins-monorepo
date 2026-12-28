---
title: Worse before better
requires: kinds
---
## Monday, 07:10, the joinery

<Scenario role="You run a small workshop that makes wooden window frames. Customers are waiting, and the owner wants a plan by 08:00.">
### 07:10 Situation
Every frame passes through one router. Assembly and painting both have time to spare.

- The router runs 40 hours a week.
- Frames are cut in batches of 3. A batch takes 1 hour to cut, after 1 hour of setting up.
- That makes 20 batches, or 60 frames, a week.
- About 66 frames are ordered each week. The late list stands at 60 frames.
- The largest customer is moving to a new showroom in spring.

Tom, who operates the router, shows you a drawing. "If I fit fixed holders to the router bed, setting up takes 15 minutes instead of an hour. But the machine has to stand still for two full days while I do it."

### Decide: What do you tell the owner?
- [ ] Run the router for 8 extra hours every Saturday until the late list is gone.
  > You gain 4 batches, or 12 frames, a week. The late list falls to 54 after one week and 36 after four. The owner is pleased. Tom is tired, and his drawing goes back on the shelf. Setting up still takes an hour.
- [ ] Ask Tom to build the holders whenever the router has a quiet moment.
  > The router has no quiet moments. After four weeks there are two half-made holders under a bench, and the late list has grown from 60 to 84.
- [x] Stop the router on Tuesday and Wednesday and let Tom fit the holders.
  > The router has 24 hours left this week, enough for 12 batches, or 36 frames. You warn the owner that the late list will reach about 90 by Friday. He goes quiet, then agrees.
- [ ] Add a second person in assembly so that finished frames leave sooner.
  > Assembly was already waiting for the router. Now two people wait. The router still delivers 60 frames a week, and the late list grows by 6.

### Wednesday, 12:00 New information
Suppose the router was stopped. Tom is 12 hours into the 16-hour job. The holders cannot be used until the last part is bolted on.

The sales manager calls: "Two customers have shouted at me today. Put the old setup back and start cutting. We can finish this in a calmer month."

### Decide: What do you do?
- [x] Let Tom finish, and call the late customers with new dates.
  > The calls are unpleasant. On Thursday a setup takes 15 minutes. A full week now fits 32 batches, or 96 frames.
- [ ] Put the old setup back and start cutting now.
  > You win back 4 hours, which is 2 batches, or 6 frames. On Friday the late list is 84 instead of 90. Next week the router is back to 60 frames against 66 orders. The calmer month does not come.
- [ ] Let Tom finish, but keep the drop quiet so that nobody worries.
  > The holders work on Thursday. But three more customers discover their delay by themselves, and the owner says he will want a very good reason before the machine is ever stopped again.

### Debrief
The late list after each week, counting the week of the stop as week 1:

| Week | Saturday work | Router stopped for two days |
| --- | --- | --- |
| 1 | 54 | 90 |
| 2 | 48 | 60 |
| 3 | 42 | 30 |
| 4 | 36 | 0 |

For two weeks, the Saturday plan looks like the better decision. This pattern is called **worse before better**: performance drops because you take time away from output and invest it in the process.

The key cue was where the hour of setup sat. It was on the slowest step, so cutting it raised the output of the whole workshop. Saturday work did help, but only for as long as people kept giving up Saturdays.

The second decision shows where many improvements die. At noon on Wednesday, nearly all the cost had been paid and none of the benefit had arrived.
</Scenario>

## What the dip pays for

An hour can go into **output**, such as cutting frames, or into **improvement**, such as making the next setup shorter. When everyone is fully busy, improvement hours must come from output hours. That is why improving slows you down first.

The two choices send their signals at different times:

| Choice | What you see first | What you see later |
| --- | --- | --- |
| Work harder | More output at once | Output falls back when the extra effort stops |
| Improve the process | Less output | More output from the same hours |

So the early numbers favour working harder, even when improving is the better choice.

Before accepting a dip, estimate when it pays back. Add up the output you lose, then divide by the extra output you expect each week afterwards. This calculation goes beyond the notes, but it turns "trust me" into something others can check.

<Predict prompt="A research lab prepares 40 samples a week. It introduces a new method. For the first 2 weeks it manages only 25 a week. After that it manages 50 a week. How many weeks after the start of the change has total output caught up with the old method?" answer="5" unit="weeks">
The lab loses 15 samples a week for 2 weeks, so 30 samples. Afterwards it gains 10 a week, so it needs 3 more weeks. That is 2 + 3 = 5 weeks.

Check: the old method gives 5 × 40 = 200 samples. The new one gives 2 × 25 + 3 × 50 = 200.

The weekly figure looks better from week 3, but the lost output is only recovered at the end of week 5.
</Predict>

The dip is not always large. The notes make this point about software: for many engineers, stepping back to think about the process pays itself back quickly, sometimes within a single feature. "Deliver or improve" is then a false choice, because improving is also the quickest way to deliver.

## Thursday, the partners' meeting

<Scenario role="You lead a team of five caseworkers at an immigration law office. The partners want a decision before the meeting ends at noon.">
### 11:20 Situation
Each case takes its own route between caseworkers, translators and a senior lawyer. You bring this table:

| Month | Open cases at month end | Hours per person per week | Files sent back as incomplete | Meetings on how we work |
| --- | --- | --- | --- | --- |
| January | 120 | 40 | 3 in 10 | 2 |
| February | 104 | 52 | 4 in 10 | 0 |
| March | 96 | 53 | 4 in 10 | 0 |
| April | 118 | 45 | 4 in 10 | 0 |

The team spends about 50 hours a week chasing missing documents. A caseworker has suggested a document check before a case is opened, but nobody has had time to write it. The office lease is up for renewal in the autumn.

A partner says: "February and March proved that this team can do it. Let's have another push."

### Decide: What do you propose?
- [ ] Agree to another push, but limit it to four weeks.
  > Open cases fall again and the partners congratulate the team. Six weeks later the number is back near 118. One caseworker has asked to work part-time. The document check is still unwritten.
- [ ] Ask the team to write the document check on top of their current cases.
  > Everyone agrees that it matters. The first session is moved because of a hearing, and the second because of a deadline. After a month there is a file called "checklist draft" with four lines in it.
- [ ] Hire two more caseworkers.
  > They start in ten weeks. Your most experienced people then spend their days training them. Files still arrive incomplete, and now seven people chase documents.
- [x] Accept no new cases for two weeks, and use the time to write and test the check.
  > New clients are referred to another office. Fee income dips, and one partner asks twice whether this is really necessary. By the end of the second week, the check is in use for every new case.

### Five weeks later: New information
Suppose the check is in place. Files sent back have fallen from 4 in 10 to 2 in 10. Chasing documents now takes 25 hours a week instead of 50.

The same partner is delighted: "So we have 25 free hours. Let's fill them with new cases."

### Decide: How do you use the 25 hours?
- [ ] Fill them with new cases, since this is what the change was for.
  > Income rises the next month. Then a translator falls ill, cases pile up, and there is no time left to deal with it. The next idea, a shared translation glossary, waits for a quiet week.
- [x] Reserve 10 hours a week for the next fix, and use 15 to close open cases.
  > The number of open cases falls steadily. Some of the 10 hours go into a translation glossary, which shortens the next most common delay. The team starts bringing you ideas.
- [ ] Give all the hours back to the team as shorter days.
  > The team needed the rest, and the mood improves. But files are still sent back 2 times in 10, and nobody is working on the reason.

### Debrief
The strongest cue was the last column. The push worked, and the meetings about how to work disappeared at the same time. Those two facts are connected.

- **Working harder reinforces itself.** If it works, you have less **slack**, meaning time not already promised to output. You have also learned that working harder works, so you reach for it again.
- **Improving reinforces itself.** A better process frees time, and that time can pay for the next improvement.

Asking people to improve on top of a full workload failed because it created no slack. Something had to stop first. In casework, limiting open cases is a natural place to find that time.

The second decision matters as much as the first. If all the freed time goes to output, the improving loop stops after one turn.
</Scenario>

## Week six at the blood clinic

<Scenario role="You manage a walk-in blood test clinic at a hospital. The director wants to know today whether to keep the recent changes.">
### 09:30 Situation
Six weeks ago the clinic made two changes on the same day:

- A new label system for the tubes. Mislabelled tubes have fallen from 9 a week to 2.
- A new roster. Before, 6 nurses worked from 08:00 to 12:00 and 2 from 12:00 to 16:00. Now 4 nurses work the whole day, so that everyone has an even workload.

The waiting room was also repainted, and patients like it. They do not like the wait:

| Week | Minutes per patient | Wait if you arrive at 10:00 |
| --- | --- | --- |
| Before | 6.0 | under 5 min |
| 1 | 7.5 | 86 min |
| 2 | 6.7 | 63 min |
| 3 | 6.0 | 45 min |
| 4 | 6.0 | 45 min |
| 5 | 6.0 | 45 min |
| 6 | 6.0 | 45 min |

About 55 patients an hour arrive between 08:00 and 10:00, 35 an hour until 12:00, and 15 an hour after that.

A colleague writes: "Change always hurts at first. We've already come down from 86 minutes. We have to hold our nerve."

### Decide: What do you recommend?
- [ ] Keep both changes for six more weeks so that the staff can settle in.
  > In week twelve the wait at 10:00 is still 45 minutes. The nurses were already working at full speed in week 3. Complaints have doubled, and the director now doubts the label system too.
- [x] Bring back the old roster and keep the label system.
  > The next morning, 6 nurses can see 60 patients an hour and 55 arrive. The wait falls below 5 minutes. Mislabelled tubes stay at about 2 a week.
- [ ] Undo both changes and return to what worked.
  > The morning wait disappears. So does the benefit of the labels: mislabelled tubes climb back towards 9 a week, and the staff have learned a system for nothing.
- [ ] Add a fifth nurse for the whole day.
  > Five nurses see 50 patients an hour while 55 arrive. The wait at 10:00 falls to about 12 minutes. In the afternoon, 5 nurses share 15 patients an hour. You pay for 8 extra hours a day and still have a queue.

### Debrief
This looked like worse before better, and part of it was. The label system caused a real learning dip. Minutes per patient rose, improved each week, and were back to normal in week 3.

What remained had a different cause. Four nurses can see 40 patients an hour. When 55 arrive, the queue grows by 15 every hour, so 30 people are waiting at 10:00. No amount of practice changes that.

The cue was the flat line from week 3 to week 6, together with a normal time per patient. The learning was over and the wait was still there.

This is a service queue, limited by peaks in demand. The even roster had moved capacity away from the peak. Holding your nerve only helps when something is still getting better.
</Scenario>

## Investment or damage

The notes explain why things typically get worse before they get better. They do not say that every drop leads to something better. This part goes beyond the notes, because "it gets worse first" can also be used to defend a bad change.

Ask four questions, preferably before you start:

- **What are we building?** Name it: a skill, a tool, a shorter setup, fewer errors.
- **Does it act on what limits this process?** A faster step that was not the limit gives you the dip without the gain.
- **What should move first?** Choose an early sign, such as setup time or files sent back. It should improve before total output does.
- **When do we stop and reconsider?** Set a date and a lowest acceptable level.

If you cannot answer the first two, do not begin. If the early sign has stopped moving and the result is still poor, look for another cause.

<Classify prompt="Performance has dropped in each case. Is the drop likely to pay back, or will waiting not help?">
### Likely to pay back
- A design studio is slow in its new drawing tool, but a little faster each day
- A bakery bakes less for a week while a second person learns to run its only oven, which often stands idle during breaks
- A software team spends a day repairing an unreliable test that forces most changes to be run twice
### Waiting will not help
- A help desk moved staff away from lunchtime, and lunchtime waits have been equally long for two months
- A bakery lost two days installing a faster mixer, while its only oven was already full all day
- A research group must now follow fixed steps in a fixed order, and learns less from each month of tests
</Classify>

<Recall prompt="Improving the process and working harder are both self-reinforcing. Explain how each loop works, and what low slack does to performance in the long run.">
Improving: a better process frees time, and that time can be used to improve the process further.

Working harder: if it works, you have even less slack for improvement, and you have learned that working harder works. So you do it again.

Low slack lowers the rate of improvement, and that lowers long-term performance.
</Recall>

## Friday, 15:00, the catering kitchen

<Scenario role="You are head chef at a catering company. Tomorrow at 14:00 you serve a wedding with 180 guests.">
### 15:00 Situation
You have three cooks, including yourself.

- Working time left: 15:00 to 20:00 today and 08:00 to 14:00 tomorrow. That is 11 hours each, or 33 cook-hours.
- Preparation still to do: 30 cook-hours.
- Plating: the three of you finish 3 plates a minute, so 180 plates take 60 minutes. The couple has agreed to that.
- The flowers have arrived early and are blocking the corridor to the office.

Your sous-chef has an idea: "If we turn the plating tables into one line, we could do 5 plates a minute. We need two hours, all three of us, to move things and practise. Let's do it now."

You think the idea is good.

### Decide: What do you answer?
- [ ] Do it now, since tomorrow is exactly when the speed is needed.
  > The two hours cost 6 cook-hours. You have 27 left for 30 hours of preparation. Plating goes quickly on Saturday, but the sauces are not ready and the first course is late.
- [ ] Turn it down, and tell her that the kitchen works well as it is.
  > The wedding goes smoothly. She does not mention the idea again, or the next one.
- [x] Keep tomorrow's plan, and agree now on a day next week to try it.
  > Preparation is finished with a little time to spare. Plating takes 60 minutes as agreed. During service she notes on a card where people cross paths.

### Monday, 09:00 New information
The wedding went well. The calendar shows ten more plated events of about the same size over the next nine weeks. Tomorrow is quiet.

The owner says: "Saturday was superb. Just do the same thing every time."

### Decide: What do you do about the tables?
- [x] Use two hours tomorrow to rearrange them and practise.
  > Tuesday's small orders go out later than usual. At the next event, 180 plates take about 36 minutes, and the food reaches the tables hotter.
- [ ] Wait until the season is over in nine weeks, when there is more time.
  > All ten events are plated in the old way. When the season ends, two cooks go on holiday, and nobody remembers what was on the card.
- [ ] Hire an extra cook for each of the ten events.
  > With four cooks at the same pace, plating takes 45 minutes. It works, and you pay for it again at every event.

### Debrief
The idea was the same on Friday and on Monday. What changed was the slack and the time left to earn the cost back.

- **Friday:** the change cost 6 cook-hours, and there were only 3 to spare. It would have saved 24 minutes for three cooks, or 1.2 cook-hours, at a single event.
- **Monday:** the cost was still 6 cook-hours, but each event saves 1.2. It pays back after 5 events, and ten are booked.

So pushing through can be the right call when the deadline is close and there is no slack. The danger comes afterwards. The push worked, so it is tempting to make it the method. The owner's sentence on Monday was the start of the working-harder loop.

When you meet a slow process, recognise its type first and find what limits it. Then check what the change costs, where the time will come from, what should improve first, and whether there is enough time left for it to pay back.
</Scenario>

<Next>
- finding-slack: Finding slack | Where does time to improve come from?
  - limits: Limiting open work | Why does starting less finish more?
    - variation: Busy means slow | Why do queues explode when everyone is busy?
      - designing-for-surprise: Designing for surprise | How much spare capacity is worth paying for?
- small-experiments: Small experiments | How do you test a change before you commit?
  - leading-indicators: Early signs | How do you know a change works before results?
    - measure: Noise or signal | Did it improve, or was it just a good week?
      - learning-organisation: A process that improves itself | How do you make improvement survive its founder?
- invisible-prevention: Invisible prevention | Why does nobody get credit for avoided problems?
  - firefighting-trap: The firefighting trap | How does a team escape constant emergencies?
</Next>
