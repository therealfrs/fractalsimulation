# Feras Aldahlawi
# Nov. 26
# Monte Carlo simulation (reactive draws removing up to 4 green beads)
import argparse
import random
import time

INITIAL_BAG = 44 * "g" + 20 * "b" + 15 * "y" + 11 * "r" + 2 * "w" + "k"


def positive_int(value):
    """Parse a strictly positive integer CLI argument."""
    ivalue = int(value)
    if ivalue <= 0:
        raise argparse.ArgumentTypeError("must be a positive integer")
    return ivalue


def run_simulation(num_iterations, rng=None):
    """Run num_iterations reactive-draw trials and return Q1..Q5 percentages."""
    if num_iterations <= 0:
        raise ValueError("num_iterations must be a positive integer")
    if rng is None:
        rng = random.Random()

    question = [0, 0, 0, 0, 0]
    counter = {"g": 0, "b": 0, "y": 0, "r": 0, "w": 0, "k": 0}

    for _ in range(num_iterations):
        bag = INITIAL_BAG
        for _ in range(0, 19):
            draw = rng.choice(bag)
            if draw == "g" and counter["g"] < 4:
                bag = bag[1::]
            counter[draw] += 1
        if counter["w"] > 0 and counter["k"] > 0:
            question[0] += 1
        if counter["b"] > counter["r"]:
            question[1] += 1
        if counter["b"] > counter["y"]:
            question[2] += 1
        if counter["y"] > counter["r"]:
            question[3] += 1
        if counter["g"] < (
            counter["b"] + counter["y"] + counter["r"] + counter["w"] + counter["k"]
        ):
            question[4] += 1
        for k in counter:
            counter[k] = 0

    return [100.0 * q / num_iterations for q in question]


def parse_args(argv=None):
    parser = argparse.ArgumentParser(
        description="Monte Carlo reactive-draw simulation from the 93-bead bag."
    )
    parser.add_argument(
        "num_iterations",
        type=positive_int,
        help="Number of simulation trials to run (positive integer)",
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
    start = time.time()
    rng = random.Random(args.seed)
    p = run_simulation(args.num_iterations, rng=rng)
    end = time.time()

    print(" Q1   Q2   Q3   Q4   Q5")
    print(p)
    print(f"it took {end - start} seconds")


if __name__ == "__main__":
    main()
