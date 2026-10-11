for n in [0, 1, 11, 128, 255]:
    print(count_bits(n), lowest_bit(n))
print(single_number([4, 1, 2, 1, 2]))
print(single_number([7]))
print(single_number([-3, 5, 5]))
print("".join("[" + " ".join(map(str, sub)) + "]" for sub in all_subsets([1, 2, 3])))
print(len(all_subsets([])))
