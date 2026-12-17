# Author: Dr. Jeffery Brown
# Monte Carlo simulation for Physics class
import argparse
import random
import time

NTRIALS = 1000000

SPACER = 100

GREEN = 1
YELLOW = 2
RED = 3
BLUE = 4
WHITE = 5
BLACK = 6
# TheBagHolds = { GREEN:44, YELLOW:15, BLUE:11, RED:11, WHITE:2, BLACK:1 }
# this is for Fall 2010 contents of the bag
TheBagHolds = {GREEN: 44, YELLOW: 15, BLUE: 20, RED: 11, WHITE: 2, BLACK: 1}
COLORLIST = [GREEN, YELLOW, RED, BLUE, WHITE, BLACK]
COLORS = {
    GREEN: "green",
    YELLOW: "yellow",
    RED: "red",
    BLUE: "blue",
    WHITE: "white",
    BLACK: "black",
}


def compareTwoCounts(x1, x2):
    print("top of compareTwoCounts, x1 = %d, x2 = %d" % (x1, x2))
    if x1 > x2:
        print("returning %d > %d" % (x1, x2))
        return 1
    elif x1 < x2:
        print("returning %d < %d" % (x1, x2))
        return 2
    elif x1 == x2:
        print("returning %d = %d" % (x1, x2))
        return 3
    else:
        print("Fell thru!")
        return 0


def Btester(TBH, ansrDict):
    # More red than blue, vice versa, or same number?
    return (
        compareTwoCounts(TBH[RED], TBH[BLUE])
        == compareTwoCounts(ansrDict.get(RED, 0), ansrDict.get(BLUE, 0))
    )


def Bt2():
    tbh = {RED: 3, BLUE: 3}
    ad = {}
    for r in range(5):
        ad.clear()
        ad[RED] = r
        for b in range(5):
            ad[BLUE] = b
            res = Btester(tbh, ad)
            S = "r = %d, b=%d, Btester gave %d = %s" % (r, b, res, res)
            print(S)


def fillTheBag():
    """
    Creates a list of ints, each of which is one of the COLORS, such that
    there are as many instances of each COLOR as given in TheBagHolds[COLOR].
    """
    TheBag = []
    for color in TheBagHolds:
        n = TheBagHolds[color]
        for _ in range(n):
            TheBag.append(color)
    return TheBag


def BagCopy(origBag):
    """
    Create a (deep) copy of a list, but ensure that the order of the list
    is such that the colors alternate as much as possible.
    """
    bc = []
    BagRemains = {}
    for c in COLORLIST:
        BagRemains[c] = TheBagHolds[c]
    lastc = 0
    while len(bc) < sum(TheBagHolds.values()):
        NotAdded = True
        while NotAdded:
            c = lastc + 1
            if c > len(COLORLIST):
                c = 1
            if BagRemains[c] > 0:
                bc.append(c)
                BagRemains[c] -= 1
                NotAdded = False
            lastc = c
    return bc


def makekey(rolldict):
    """
    @param rolldict: a dict with the counts pulled in each color

    Creates a single int which unambiguously gives how many of each color
    are present in the roll.  (All information about the order in which
    things were picked is destroyed, though.)
    """
    ansr = 0
    for color in COLORLIST:
        if color in rolldict:
            item = rolldict[color]
            ansr += pow(SPACER, color) * item
    return ansr


def makerolldir(roll):
    """
    takes a list of drawn beads and creates a dict whose keys are COLORS
    and values are the count of that color drawn.
    """
    ansr = {}
    for bead in roll:
        if bead in ansr:
            ansr[bead] += 1
        else:
            ansr[bead] = 1
    return ansr


def unmakekey(key):
    """
    takes the single int key made by makekey and turns it into both a dict
    whose keys are COLORS and values are the count of beads of that color,
    and a string describing the same information.

    returns both a dict and a string.
    """
    textansr = ""
    ansrD = COLORS.fromkeys(COLORS.keys(), 0)
    color = 0
    while key > 0:
        key //= SPACER
        color += 1
        n = key % SPACER
        if n > 0 or color == GREEN:
            ansrD[color] = n
            if len(textansr) > 0:
                textansr += ", "
            if color == GREEN and n == 0:
                textansr += "NO " + COLORS[color]
            else:
                textansr += "%d " % n + COLORS[color]
    return (ansrD, textansr)


class Evaluator(object):
    """
    Class for telling whether a set of draws got the right answer with
    respect to the bag's actual contents.
    """

    def __init__(self):
        self.FirstOneBigger = 1
        self.SecondOneBigger = 2
        self.SameNumber = 3
        self.Undefined = 0

    def createScoresheet(self):
        """
        Creates and returns a dict with 5 entries.  The keys are the letters
        A thru E, corresponding to the five questions to be scored.  The values
        are 2-item dicts whose keys are True and False, corresponding to
        whether a particular run got the correct answer.  The values are 0 to
        start.  It is expected that the values will be incremented for each
        trial run that is "correct" or "incorrect".
        """
        cs = {}
        cs["A"] = {True: 0, False: 0}
        cs["B"] = {True: 0, False: 0}
        cs["C"] = {True: 0, False: 0}
        cs["D"] = {True: 0, False: 0}
        cs["E"] = {True: 0, False: 0}
        return cs

    def QuestionA(self, ansrDict, dbg=False):
        """
        All the Questions return True if this ansrDict has the right
        answer relative to TheBag, and false otherwise.

        For question A, all we need to do is count the "unknown" colors
        found, since the students may take as given (whether they find
        any or not) that there are green, yellow, red, and blue in the bag.
        """
        known = {GREEN, YELLOW, BLUE, RED}
        cc = [c for c in COLORS if c not in known]
        ac = [c for c in ansrDict if c not in known and ansrDict[c] > 0]
        if dbg:
            print("remaining cc is " + str(cc))
            print("remaining ac is " + str(ac))
            print("len(ac) == len(cc) tests %d" % (len(ac) == len(cc)))
        return len(ac) == len(cc)

    def compareTwoCounts(self, x1, x2):
        if x1 > x2:
            return self.FirstOneBigger
        elif x1 < x2:
            return self.SecondOneBigger
        elif x1 == x2:
            return self.SameNumber
        else:
            return self.Undefined

    def QuestionB(self, ansrDict):
        # More red than blue, vice versa, or same number?
        return self.compareTwoCounts(
            TheBagHolds[RED], TheBagHolds[BLUE]
        ) == self.compareTwoCounts(ansrDict.get(RED, 0), ansrDict.get(BLUE, 0))

    def QuestionC(self, ansrDict):
        # More yellow than blue, vice versa, or same number?
        return self.compareTwoCounts(
            TheBagHolds[YELLOW], TheBagHolds[BLUE]
        ) == self.compareTwoCounts(ansrDict.get(YELLOW, 0), ansrDict.get(BLUE, 0))

    def QuestionD(self, ansrDict):
        # More yellow than red, vice versa, or same number?
        return self.compareTwoCounts(
            TheBagHolds[YELLOW], TheBagHolds[RED]
        ) == self.compareTwoCounts(ansrDict.get(YELLOW, 0), ansrDict.get(RED, 0))

    def QuestionE(self, ansrDict):
        # More greens than all others put together?
        realgreens = 0
        realnongreens = 0
        trialnongreens = 0
        trialgreens = 0
        for c in COLORS:
            if c == GREEN:
                realgreens = TheBagHolds[GREEN]
                if c in ansrDict:
                    trialgreens = ansrDict[GREEN]
            else:
                realnongreens += TheBagHolds[c]
                if c in ansrDict:
                    trialnongreens += ansrDict[c]
        real = self.compareTwoCounts(realgreens, realnongreens)
        trial = self.compareTwoCounts(trialgreens, trialnongreens)
        if real == trial:
            return True
        elif real == self.SecondOneBigger and trial == self.SameNumber:
            return True
        elif real == self.SameNumber and trial == self.SecondOneBigger:
            return True
        else:
            return False

    def score(self, ansrDict, scoresheet, dbg=False):
        """
        takes a dict constructed from a trial's list of beads drawn and
        updates the scoresheet to include how it did.
        """
        A = self.QuestionA(ansrDict, dbg)
        B = self.QuestionB(ansrDict)
        C = self.QuestionC(ansrDict)
        D = self.QuestionD(ansrDict)
        E = self.QuestionE(ansrDict)
        scoresheet["A"][A] += 1
        scoresheet["B"][B] += 1
        scoresheet["C"][C] += 1
        scoresheet["D"][D] += 1
        scoresheet["E"][E] += 1


class Strategy(object):
    """
    base class for all bead-drawing strategy objects.
    """

    def __init__(self, RawPulls):
        """
        RawPulls is the number of beads drawn in all.  Must be
        at least 20, and must be a multiple of 5.
        """
        if RawPulls < 20 or RawPulls % 5 != 0:
            raise ValueError("RawPulls must be at least 20 and a multiple of 5")
        self.RawPulls = RawPulls

    def Draw(self, RNG, TheBag):
        """
        the Draw method must be overridden by all the derived classes.
        It returns a list of length self.RawPulls which is the sequence
        of beads drawn.
        """
        raise NotImplementedError


class Quintets(Strategy):
    def Draw(self, RNG, TheBag):
        grabbed = []
        ngrabs = self.RawPulls // 5
        for _ in range(ngrabs):
            roll = RNG.sample(TheBag, 5)
            grabbed.extend(roll)
        return grabbed


class Singles(Strategy):
    def Draw(self, RNG, TheBag):
        grabbed = []
        for _ in range(self.RawPulls):
            g = RNG.choice(TheBag)
            grabbed.append(g)
        return grabbed


class Reactive1(Strategy):
    """
    If the draw isn't green, put it back.
    If the draw is green and there's fewer than 4 beads held out, keep it out.
    If the draw is green and there's already 4 green ones held, stop removing
    green beads.
    """

    def Draw(self, RNG, TheBag):
        held = []
        draws = []
        Bag = BagCopy(TheBag)
        while len(draws) < self.RawPulls:
            d = RNG.choice(Bag)
            draws.append(d)
            if d == GREEN and len(held) < 4:
                held.append(d)
                i = Bag.index(d)
                del Bag[i]
        return draws


class Simulation(object):
    """
    The Simulation object creates a Strategy object and then performs
    ntrials executions of the strategy, counting all the results.
    """

    def __init__(self, S, Pullcount):
        ss = S.lower()
        if ss.startswith("quintets"):
            TheStrategy = Quintets(Pullcount)
        elif ss.startswith("singles"):
            TheStrategy = Singles(Pullcount)
        elif ss.startswith("reactive1"):
            TheStrategy = Reactive1(Pullcount)
        else:
            raise ValueError("unrecognized strategy, got " + S)
        self.strategy = TheStrategy
        self.strategyName = ss.strip()

    def reportCard(self, ntrials, scoresheet):
        print(
            "\n\n -*-*-*-*-*-\nReport card for %d trials using strategy %s"
            % (ntrials, self.strategyName)
        )
        print("   Each trial has a total of %d beads drawn" % self.strategy.RawPulls)
        bs = {}
        bs["A"] = "A: total number of colors in bag"
        bs["B"] = "B: more red than blue"
        bs["C"] = "C: more yellow than blue"
        bs["D"] = "D: more yellow than red"
        bs["E"] = "E: more greens than all others combined"
        for q in ["A", "B", "C", "D", "E"]:
            qs = scoresheet[q]
            print("Question " + bs[q])
            print("     correct %d,  incorrect %d" % (qs[True], qs[False]))
            assert qs[True] + qs[False] == ntrials
            rating = float(qs[True]) / float(ntrials) * 100.0
            print("      %.1f%% correct" % rating)

    def Run(self, ntrials, rng, bag):
        if ntrials <= 0:
            raise ValueError("ntrials must be a positive integer")
        BigE = Evaluator()
        scoresheet = BigE.createScoresheet()
        BigD = {}
        for i in range(ntrials):
            if i % 100000 == 1:
                print("draw number %d  %s" % (i, time.asctime()))
            d = self.strategy.Draw(rng, bag)
            dd = makerolldir(d)
            BigE.score(dd, scoresheet)
            k = makekey(dd)
            if k in BigD:
                BigD[k] += 1
            else:
                BigD[k] = 1
        self.reportCard(ntrials, scoresheet)
        print(
            "In %d trials, there are %d different student draws"
            % (ntrials, len(BigD))
        )
        return (scoresheet, BigD)


def barfD(D):
    snorter = []
    for k in D:
        v = D[k]
        t = (v, k)
        snorter.append(t)
    snorter.sort()
    snorter.reverse()
    for t in snorter:
        k = t[1]
        (_, ss) = unmakekey(k)
        S = ss + " : " + str(D[k])
        print(S)


def positive_int(value):
    ivalue = int(value)
    if ivalue <= 0:
        raise argparse.ArgumentTypeError("must be a positive integer")
    return ivalue


def valid_pulls(value):
    ivalue = int(value)
    if ivalue < 20 or ivalue % 5 != 0:
        raise argparse.ArgumentTypeError(
            "must be at least 20 and a multiple of 5"
        )
    return ivalue


def parse_args(argv=None):
    parser = argparse.ArgumentParser(
        description="Monte Carlo bead-bag simulation (Singles, Quintets, Reactive1)."
    )
    parser.add_argument(
        "--strategy",
        type=str,
        default=None,
        help="Draw strategy: Singles, Quintets, or Reactive1",
    )
    parser.add_argument(
        "--pulls",
        type=valid_pulls,
        default=None,
        help="Total beads drawn per trial (>= 20 and multiple of 5)",
    )
    parser.add_argument(
        "--trials",
        type=positive_int,
        default=None,
        help=f"Number of trials to run (default: {NTRIALS})",
    )
    parser.add_argument(
        "--seed",
        type=int,
        default=None,
        help="Optional random seed for reproducible results",
    )
    return parser.parse_args(argv)


def main(argv=None):
    args = parse_args(argv)
    time1 = time.asctime()
    print("started this run at " + time1)
    rng = random.Random(args.seed)
    TheBag = fillTheBag()

    non_interactive = any(
        opt is not None for opt in (args.strategy, args.pulls, args.trials, args.seed)
    )
    if non_interactive:
        n = args.pulls if args.pulls is not None else 20
        ss = args.strategy if args.strategy is not None else "Quintets"
        ntrials = args.trials if args.trials is not None else NTRIALS
    else:
        s = input("Total number of beads drawn in one trial? ")
        n = int(s)
        print("\nWhich draw strategy to use?")
        ss = input("Implemented: Singles, Quintets, Reactive1: ")
        ntrials = NTRIALS

    BigS = Simulation(ss, n)
    (_, BigD) = BigS.Run(ntrials, rng, TheBag)
    print("  ended this run at " + time.asctime())
    barfD(BigD)


if __name__ == "__main__":
    main()
