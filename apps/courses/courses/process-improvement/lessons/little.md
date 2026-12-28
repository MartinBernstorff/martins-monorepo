---
title: Little's law
requires:
---
## Monday, 08:50

<Scenario role="You manage a small immigration law office. A corporate client calls at 09:30 and wants one figure: how long a file takes on average.">
### 08:50 Situation
Nobody in the office records how long files take. You do have the Monday counts, taken from the shelf list.

| Week | Open on Monday | Opened that week | Closed that week |
| --- | --- | --- | --- |
| 1 | 61 | 10 | 12 |
| 2 | 59 | 12 | 11 |
| 3 | 60 | 13 | 13 |
| 4 | 60 | 12 | 12 |
| Today | 60 | | |

Priya, a paralegal, has sent you a message: "A file is about 9 hours of real work. The one I closed on Friday took 8 days from start to finish."

The office moved to new case software in the spring. Everyone is used to it by now.

### Decide: What average do you give the client?
- [ ] About a week and a half. Nine hours of work, plus a generous margin.
  > The client plans its new hires around that date. Two weeks later its HR lead calls daily about files that are still waiting for a signature. The nine hours were right, but most of a file's life is spent waiting.
- [x] About five weeks.
  > The client is surprised, asks two questions and builds its plan around five weeks. Over the next months, some files take three weeks and some take eight. The average stays close to what you said.
- [ ] No figure yet. You will time every new file for two months first.
  > The client needs a figure for a meeting today and gets one from another firm. Your timing study would have been sound, but the counts on your desk already held an answer.
- [ ] Eight days, since that is the latest real measurement.
  > Priya's file was a simple renewal that skipped most of the queue. The next ten files take far longer, and the client stops trusting your dates.

### 09:50 New information
The client is happy and sends 24 extra files at once. Tom, a partner, wants all 24 opened today "so they can see movement".

The usual 12 or so new files a week will keep coming. Every file needs a signature from Marta, the only senior solicitor. There are always files waiting on her desk, and she gets through about 12 a week. She also spends time on routine form checks that a paralegal could do.

### Decide: What do you do with the 24 files?
- [ ] Open all 24 today, as Tom asks.
  > Letters go out by Thursday and the client sees movement. On Friday the office has closed 12 files, as usual. There are now 84 open, and the average drifts towards seven weeks, for your other clients too.
- [ ] Open all 24 and ask the paralegals to work overtime.
  > Drafts get finished faster and land on Marta's desk faster. She still signs about 12 a week. You pay overtime for a taller pile.
- [x] Hold open files at about 60, start one when one closes, and move the form checks off Marta.
  > Tom has to tell the client that some files will start later, which is an awkward call. Files under way stay at about five weeks. With the checks gone, Marta signs more each week, and the held files start to go through.

### Debrief
The cue that mattered was the pair of counts: about 60 files open and about 12 closed per week. At that rate it takes 60 / 12 = 5 weeks for the office to work through what is open. That is also the average time a file spends there. You timed nothing.

This relationship is called **Little's law**. The next chapter gives it in full.

The nine hours measured *work*. The client asked about *elapsed time*, which includes waiting. Priya's eight days were real, but they described one file.

In the second decision, the expert cue was Marta's desk. Work always waited there, so opening more files could not make more files finish. With 84 open and still 12 closed per week, the average becomes 84 / 12 = 7 weeks.

One caution: holding files at the door does not remove the wait for the client, whose clock is already running. It keeps the wait visible and protects the files under way. Only closing more files, or taking in fewer, shortens the total. That is why moving the form checks mattered.
</Scenario>

## One formula, three conditions

Here is what you used with the law office:

**Work in progress = throughput × lead time**

- **Work in progress (WIP)** is the average number of items started but not finished.
- **Throughput** is how many items finish per unit of time.
- **Lead time** is how long one item takes from start to finish, waiting included.

Know any two and you have the third. With 30 tickets open and 5 closed per day, a ticket takes 30 / 5 = 6 days on average.

To see why, picture items handled in order of arrival. A new ticket joins and finds about 30 open. They leave at 5 a day, so about 6 days pass before it has worked its way through. The average also holds when items are not handled in order.

### When you can trust it

- **Stable.** Over the period, about as much finishes as starts. The law office opened 47 files in four weeks and closed 48.
- **Same boundaries.** All three measures start and stop at the same points in the process.
- **Same units.** Don't mix jobs per hour with minutes, or working days with calendar days.

The law is also only about averages. It says nothing about how long the unluckiest item takes. If a client asks for a date you will almost never miss, this formula cannot supply it.

Try one, and watch the units.

<Predict prompt="A phone repair bench has 6 phones open on average and finishes 4 per working day. A working day is 8 hours. The bench is stable. What is the average lead time in working hours?" answer="12" unit="working hours">
Lead time = WIP / throughput = 6 / 4 = 1.5 working days. At 8 hours per day, that is 12 working hours. If you answered 1.5, your division was right, but the unit was days.
</Predict>

## Monday 23 March, 07:30

<Scenario role="You run a bicycle workshop with four mechanics. The new booking page goes live at noon and has a box labelled: usual repair time.">
### 07:30 Situation
Your assistant Jonas has prepared the numbers.

| Monday | Bikes waiting or on a stand | Brought in that week | Finished that week |
| --- | --- | --- | --- |
| 2 March | 40 | 35 | 20 |
| 9 March | 55 | 35 | 20 |
| 16 March | 70 | 35 | 20 |
| 23 March | 85 | | |

His note says: "On average 62.5 bikes here, 20 finished a week. That makes about 3 weeks. Shall I put that in the box? Or we could work on fewer bikes at once, I read that this speeds things up."

Each mechanic already works on one bike at a time and finishes it before taking the next. About half the bikes are electric, but they take no longer than the others. Bikes are repaired in the order they came in.

### Decide: What goes live at noon?
- [x] No usual time. The page offers 20 repair slots a week, and people already in line get a date based on the bikes ahead of them.
  > Some customers go elsewhere, and that hurts in the best month of the year. The pile stops growing at about 85. Someone who leaves a bike today hears "a bit over four weeks", and that turns out to be about right.
- [ ] "About 3 weeks", as Jonas worked out.
  > Bikes keep coming in at 35 a week. Four weeks later 145 are waiting, and a new customer faces more than seven weeks. The page still says three.
- [ ] No usual time yet. First, limit the workshop to three bikes on stands at once.
  > One mechanic now has no bike to work on. Fewer than 20 get finished each week, and the pile grows faster than before.
- [ ] "About 4 weeks", to be safe, and keep accepting every bike.
  > This is close to right for a bike left today. By mid-April it is too low, and it gets worse each week. The box gives a fixed answer to a question whose answer keeps moving.

### Debrief
This looked like the law office: a pile, a weekly output, a tidy division. The structure was different. 35 bikes came in each week and 20 went out, so the pile grew by 15 a week. The process was **not stable**, and there was no usual repair time to publish.

An expert reads the columns for in and out before dividing anything. If they differ by a lot, the first finding is the gap itself.

"Work on fewer at once" was also the wrong tool. The four bikes on stands were not the problem, since each was being worked on. The other 81 were waiting because more came in than four mechanics could repair. That takes less intake or more capacity.

You could still give a date to one customer: 85 bikes ahead, 20 finished a week, a little over 4 weeks. That is a forecast for one place in a line handled in order. It goes slightly beyond the course sources, and it holds only while output stays at 20 and nobody jumps the line.

Once intake matches output, the pile settles and the law becomes usable again.
</Scenario>

## Tuesday, 10:15, the sample lab

<Scenario role="You coordinate a research lab that analyses tissue samples. The director wants a rule by lunch for how many samples may be open at once.">
### 10:15 Situation
Each sample goes through four steps. Each step can handle one sample at a time.

| Step | Hours per sample |
| --- | --- |
| Prepare | 1 |
| Sequence | 2 |
| Analyse | 1.5 |
| Report | 1.5 |

Today the lab keeps 8 samples open. When one finishes, the next comes out of the freezer, where there are always more. The lab finishes 4 samples per 8-hour day, and a sample takes 16 working hours from freezer to report.

The director writes: "Results take too long once we start. I want them much faster, but we promised the funder 4 samples a day. The new freezer arrives on Thursday, by the way."

For now, assume the step times are exact.

### Decide: How many samples may be open at once?
- [ ] Five
  > Samples now take 10 hours, and the lab still finishes 4 a day. The director is pleased, then asks why there is still a small line in front of the sequencer.
- [ ] One
  > Each sample takes 6 hours, with no waiting at all. The sequencer stands idle for four of every six hours. Output falls to about 1.3 a day, and the funder calls.
- [ ] Eight, as now
  > Nothing changes. The lab makes 4 a day, and each sample still spends 10 of its 16 hours waiting.
- [x] Three
  > Samples take 6 hours, and the lab still finishes 4 a day. On paper, nothing waits and the sequencer never stops.

### Two weeks later
The real lab is less tidy than the table. Some samples need extra preparation, and some analyses run long. With three open, the lab finished 35 samples in 10 working days, or 3.5 a day. The technician at the sequencer says: "A few times a week I have nothing to load."

### Decide: What do you change?
- [ ] Go down to two, to put more focus on each sample.
  > The sequencer runs out of samples more often. Output drops well below 3 a day.
- [x] Go up to four, and watch output and time for two weeks.
  > The lab finishes 38 samples in the next 10 days, or 3.8 a day. A sample takes about 8.4 working hours, roughly half of what it was. You show the director both numbers, and she decides whether to try five.
- [ ] Go back to eight, since the limit cost output.
  > Output recovers to about 4 a day, and samples take about 16 hours again. You have given up the whole gain to win back half a sample a day.

### Debrief
The key cue was the slowest step. Sequencing takes 2 hours, so the lab can never finish more than 4 samples in 8 hours, however many are open.

| Open | Finished per day | Hours per sample |
| --- | --- | --- |
| 1 | 1.3 | 6 |
| 2 | 2.7 | 6 |
| 3 | 4 | 6 |
| 5 | 4 | 10 |
| 8 | 4 | 16 |

Up to three, more open work gives more output. Past three, the sequencer is always busy, and every extra sample only adds waiting. Three comes from 6 hours of total work divided by the 2 hours of the slowest step.

So the law does **not** promise that cutting WIP leaves throughput alone. Cut too far and the slowest step has nothing to do.

The second decision turned on the technician's remark. The table assumed exact times. Real work varies, so real processes usually need somewhat more open work than the tidy minimum. The later lesson *Variation and busyness* covers why.

Note also where this clock starts: at the freezer door. A researcher who sent in a sample last month counts the freezer time too. That difference is the subject of the next chapter.
</Scenario>

## Day two at the insurer, 14:00

<Scenario role="You are a consultant on your first diagnostic, at an insurance company. You present your first findings to the claims director at 09:00 tomorrow.">
### 14:00 Situation
The director's opening line yesterday was: "Customers complain that we are slow, but our dashboard says 4 days."

You have collected this:

- Dashboard, average handling time: 4 working days
- Claims open right now, from the main system: 300, about the same as in each of the last six months
- Claims received: about 20 per working day
- Claims closed: about 20 per working day
- The claims floor is being repainted, and two teams have swapped desks

You work it out on paper: 300 / 20 = 15 working days.

### Decide: What do you do with the two numbers?
- [x] Ask the dashboard's owner when its clock starts and stops, and walk three claims through from arrival to payment.
  > It takes 90 minutes. The dashboard's owner is glad that someone finally asked. You come back with an explanation, and nobody feels accused.
- [ ] Prepare a slide saying the dashboard is wrong and the real figure is 15 days.
  > At 09:00 the dashboard's owner explains exactly what it measures, and he is right. The rest of the hour goes to defending your method.
- [ ] Go with 4 days, since it is measured and yours is only a calculation.
  > You tell the director that the process looks healthy. She shows you a folder of complaints about claims that took three weeks.
- [ ] Ask for two weeks to time claims properly.
  > The director agrees, a little disappointed. Two weeks later you know what an afternoon of questions would have told you.

### 15:30 New information
The dashboard starts when a claim is assigned to a handler and stops at the decision. The count of 300 covers everything from arrival to payment.

| Stage | Claims there now |
| --- | --- |
| Arrived, not yet assigned | 180 |
| With a handler | 80 |
| Decided, waiting for payment | 40 |

All three numbers have been steady for months.

### Decide: What do you lead with tomorrow?
- [ ] Coach the handlers to cut their 4 days to 3.
  > The handlers hear that they are the problem. If it works, customers wait 14 days where they used to wait 15.
- [ ] Assign all 180 waiting claims today, so that nothing sits unassigned.
  > The unassigned pile disappears and handlers' inboxes overflow. The dashboard climbs towards 13 days, while customers still wait about 15.
- [x] Show that about 9 of the 15 days pass before anyone is assigned, and propose finding out why.
  > The director is quiet for a moment, then says: "Nobody has ever shown me that." She gives you access to the intake team for the rest of the week.

### Debrief
The cue was two honest numbers that disagreed. An expert does not start by choosing one. The expert asks whether both cover the **same boundaries**. Here they did not.

About 20 claims a day pass through each stage, so you can apply the law stage by stage:

- Not yet assigned: 180 / 20 = 9 days
- With a handler: 80 / 20 = 4 days, which matches the dashboard
- Waiting for payment: 40 / 20 = 2 days

Together that makes 15 days. Eleven of them were waiting that nobody measured. This is one of the law's best uses in a diagnostic: checking a number you were given, and finding hidden waiting.

Assigning everything at once only moves claims from one pile to another. No more claims get closed.

Be careful about what you have shown. You know *where* the time goes, but not *why*. Handlers may be short of time, or intake may be slow. The 180 may also be an old backlog that never got cleared. In that last case, a one-time push could remove most of the wait for good, provided the team normally keeps up with 20 a day. This goes beyond the course sources, and it is why the right headline was a finding and a question, not a fix.
</Scenario>

## Now without looking

<Recall prompt="Write down the formula, its three conditions, and why starting more work can make everything later.">
WIP = throughput × lead time.

The process must be stable, and the measures must share the same boundaries and the same units.

Once the slowest step is always busy, throughput can't rise. Any extra open work goes straight into waiting, so lead time grows in proportion.
</Recall>

In a diagnostic, the division is the easy part. The skill is knowing when to pause before you divide.

<Classify prompt="Someone divides open items by output to get a lead time. What do you say to each case?">
### Go ahead
- A helpdesk has 45 tickets open on average. About 15 arrive and 15 are closed each day.
- A museum has 200 visitors inside on average. About 100 arrive and 100 leave each hour.
### The pile is changing
- A planning office receives 50 applications a month and decides 30.
- A shop is clearing its returns after the holidays. It had 400 open two weeks ago and has 150 now.
### The boundaries don't match
- A bakery counts all cake orders since the customer's call, but its output figure covers only the cakes that need icing.
- A recruiter counts everyone who has applied, but output is the number of interviews held.
### It asks for more than an average
- A courier wants to promise a time that 99 of 100 parcels will meet.
- A patient asks for the longest she might have to wait.
</Classify>

### Try it on your own work

Pick a real process, at work or at home. An inbox of requests, a list of repairs or a review queue will do.

- Choose where the clock starts and where it stops. Write both down.
- Guess the average lead time before you count anything.
- Count what is open now, and what finished last week.
- Check whether about as much started as finished. One week can mislead, so look at several if you can.
- Divide, then compare the result with your guess.

If the result is much longer than your guess, look for the place where items sit and nobody counts them. If you are weighing up consulting, notice whether you enjoy that search. It is a large part of a first diagnostic.

<Next>
- promise-dates: Promising a date | How sure can you be of a delivery date?
  - ageing-work: Ageing work | Which open item needs attention today?
    - portfolio-forecast: Forecast a whole portfolio | When will forty projects really finish?
- hidden-queues: Queues nobody counts | Where does work wait without being seen?
  - honest-dashboards: Honest dashboards | Does this number match what customers feel?
- crowd-flow: People as flow | How long do visitors stay, without asking them?
  - road-jams: Why roads jam | Why can more cars mean fewer arrivals?
    - outbreak-beds: Beds in an outbreak | How many beds will an outbreak fill?
      - national-surge: Plan a national surge | How does a country prepare for a wave?
</Next>
