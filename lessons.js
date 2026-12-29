// Original, display-only tutorials. No guide, card or reading identifiers are rewritten.
const topicTutorial = (() => {
  const gpu = {
    Hardware: [
      'How does one instruction change four pixels?',
      'A kernel is a small program for one job. Imagine giving each pixel its own copy of the job. A lane is a hardware position that can do arithmetic for one of those copies.',
      'output[i] = input[i] + 5',
      'i is a pixel number starting at zero. Brackets select that pixel. Input and output are lists of brightness values.',
      'Number four pixels 0 to 3. Their brightness values are 12, 30, 41 and 60.',
      'Issue “add 5” once across four lanes. Lane 0 reads 12 while lane 1 reads 30.',
      'Write back 17, 35, 46 and 65. One instruction operated on several data values. This is single instruction, multiple data (SIMD).',
      'A GPU groups threads into waves. The four-lane example zooms in on the arithmetic. A real wave can be wider than the arithmetic hardware.'
    ],
    Residency: [
      'How many groups can fit at once?',
      'A compute unit (CU) keeps several groups ready so it can switch to another wave when one waits. Each group reserves storage for as long as it stays.',
      'groups = min(register limit, shared storage limit, hardware limit)',
      'min takes the smallest limit. A register holds a temporary value. Local data share (LDS) is on-chip storage shared within a group. A KiB is 1,024 bytes.',
      'Suppose each group contains 128 threads, each using 20 four-byte vector registers. One group needs 128 × 20 × 4 = 10,240 bytes.',
      'A pooled 64 KiB register budget fits 65,536 ÷ 10,240 = 6.4 groups. Round down to 6. A 32 KiB LDS budget at 8 KiB per group fits 4.',
      'With a hardware limit of 8 groups, take min(6, 4, 8) = 4. At 64 threads per wave, that is 4 × 2 = 8 resident waves.',
      'If the maximum is 16 waves, occupancy is 8/16 = 50%. Real devices may allocate registers in chunks or split them between execution units.'
    ],
    Offload: [
      'Which pixel belongs to this thread?',
      'The host processor sends data and work to the GPU. The GPU needs a way to assign each thread a different job.',
      'i = b × B + t',
      'b is the block number, B is the number of threads per block and t is the thread number inside that block. i counts across the entire launch. All three indices start at zero.',
      'Cover 10 pixels with blocks of 4. Divide 10 by 4 and round up to 3 blocks.',
      'Block 2 skips 2 × 4 = 8 jobs. Its thread 1 gets pixel 8 + 1 = 9, the last pixel.',
      'Threads 2 and 3 in that block get 10 and 11. Guard the access with i < 10. Keep all threads involved in any required group barrier.',
      'For rows of width W, row y skips y × W entries. Add column x. At W = 5, (x, y) = (2, 1) gives index 7.'
    ],
    Synchronisation: [
      'When is it safe to read a neighbour’s value?',
      'Imagine two work-items preparing adjacent cells of a shared tile. One may reach the reading step while the other is still writing.',
      'barrier(CLK_LOCAL_MEM_FENCE)',
      'In OpenCL the barrier makes all work-items in one group meet. The flag orders accesses to local memory so earlier writes are visible to the group after the meeting.',
      'A writes 7 in cell 0. B is still computing the value for cell 1. Reading cell 1 now could use stale data.',
      'A waits at the barrier. B writes 9 in cell 1 and reaches the same barrier.',
      'A can now read both cells and get 7 + 9 = 16. Before reusing the tile, wait again until every reader has finished.',
      'A fence alone orders memory operations. A barrier also makes participants wait. Neither makes two concurrent increments of the same counter indivisible. Use an atomic increment for that.'
    ],
    ISA: [
      'How does a line of code become a memory read?',
      'Clang is a compiler front end. It reads source code and translates it into an intermediate form. A compiler back end selects instructions the GPU understands. This vocabulary is its instruction set architecture (ISA).',
      'byte address = base + i × 4',
      'base is the address of the first element. i counts elements from zero. Here each occupies four bytes. A scalar register (SGPR) can hold a shared base and a vector register (VGPR) can hold a different index in each lane.',
      'With base 1000 and index 3, skip 3 × 4 = 12 bytes. Shifting the binary digits of 3 (11) left by two places gives 1100, which is 12.',
      'Request the value at address 1012. The instruction can finish issuing before the value comes back.',
      'On AMD GCN, s_waitcnt vmcnt(0) waits for the outstanding operations counted by the vector memory counter to reach zero before using a result.',
      'Read lgkmcnt as L, G, K, M. On GCN it tracks local and global data share operations, scalar memory reads and messages. AOT means ahead of time, before execution. JIT means just in time, during the run.'
    ],
    Pipeline: [
      'Can a result finish each cycle if each job takes three?',
      'A pipeline divides work into stages, like washing, drying and folding separate loads of laundry. Different jobs can occupy different stages at once.',
      'CPI = cycles elapsed ÷ instructions completed',
      'A cycle is one clock tick. CPI is the average cycles per instruction. Latency measures the wait for one result. Throughput measures results per unit of time.',
      'Use three stages of one cycle each. Job A starts in cycle 1 and finishes at the end of cycle 3.',
      'Independent job B starts in cycle 2 and finishes in cycle 4. C finishes in cycle 5.',
      'For this short batch CPI = 5/3 ≈ 1.67. A long uninterrupted stream approaches one completion per cycle.',
      'If B needs A’s answer, it may have to wait. This is a data hazard. Running a ready wave can fill the gap.'
    ],
    Divergence: [
      'Why can a busy wave waste half its work?',
      'When lanes choose different branches, the wave may run both paths in turn. Its execution mask (EXEC) records which lanes may write a result on the current path.',
      'useful fraction = active lane-steps ÷ available lane-steps',
      'One lane-step is one lane’s chance to do one instruction. Multiply active lanes by instructions separately for each path.',
      'In a four-lane wave, three lanes take path A for two instructions. That uses 3 × 2 = 6 slots.',
      'The fourth lane takes path B for four instructions. That uses 1 × 4 = 4 more.',
      'The wave offered 4 × (2 + 4) = 24 slots. It used 10, giving 10/24 ≈ 42%.',
      'A long path used by one lane is particularly expensive. This fraction measures useful slots, not wall-clock speedup.'
    ],
    Memory: [
      'Why does moving one word change the traffic?',
      'Coalescing combines nearby lane requests. Imagine memory divided into numbered parcels. Touching one byte in another parcel can require an extra transfer.',
      'segments = floor(last / S) − floor(first / S) + 1',
      'S is bytes per segment. first and last are inclusive byte addresses of a contiguous request. floor discards the fractional part. Add one because both endpoints count.',
      'Use 16-byte segments for a small picture. Four adjacent four-byte words starting at 0 touch bytes 0 to 15. All fit in segment 0.',
      'Shift the start to 4. The last word starts at 16 and ends at 19. The first segment number is floor(4/16) = 0 and the last is floor(19/16) = 1.',
      'Count 1 − 0 + 1 = 2 segments. With 64-byte segments the same boundary effect occurs for 16 words shifted by one word.',
      'For scattered accesses list the distinct segments touched. A span calculation would count gaps too.'
    ],
    Caches: [
      'What happens if two readers miss together?',
      'A cache stores recently fetched chunks called lines. A miss status holding register (MSHR) records an outstanding fetch so another request can share it.',
      'hit rate = hits ÷ lookups',
      'A hit finds the data ready. A primary miss starts a fetch. A secondary miss joins a pending fetch. Lookups count all requests in this example.',
      'Start empty. Request line A twice before it returns. The first request starts the fetch and the second joins it.',
      'After A arrives, request it twice more. Both are hits.',
      'Count two hits in four lookups, or 50%. There was just one fetch below the cache.',
      'Check how a simulator counts merged requests. A translation lookaside buffer (TLB) caches address translations, so its hits answer a different question.'
    ],
    LDS: [
      'Why add a spare column to a tile?',
      'Local data share is split into banks that can serve different words in parallel. Different words in one bank can force requests to take turns.',
      'bank = floor(byte address / 4) mod 32',
      'Assume 32 banks with four-byte words. Divide by four to obtain the word number. mod 32 means keep the remainder after division by 32.',
      'Read column zero of a tile 32 words wide starting at word 0. Successive rows start at words 0, 32, 64 and 96.',
      'Each leaves remainder zero. The four different words all need bank 0.',
      'Pad the row to 33 words. Now 0, 33, 66 and 99 give banks 0, 1, 2 and 3. The requests can use separate banks.',
      'Padding consumes extra space. Check whether the reduction in conflicts outweighs any loss of resident groups.'
    ],
    Tools: [
      'Which part of a run did you time?',
      'A simulator such as MGPUSim models how a GPU executes work. Slurm is a scheduler that allocates a machine for a job. Waiting for a machine, running a simulator and executing a simulated kernel are three different clocks.',
      'T = input time + kernel time + output time',
      'T is elapsed time for these three stages on one timeline, assuming no overlap. A kernel is the function running on the GPU. ms means milliseconds, or thousandths of a second.',
      'First validate a small case. If the input is [2, 3] and the job doubles it, expect [4, 6].',
      'Suppose the transfers take 4 ms in and 3 ms out. A 5 ms kernel gives 4 + 5 + 3 = 12 ms.',
      'Halve the kernel time. The total becomes 4 + 2.5 + 3 = 9.5 ms. The overall speedup is 12/9.5 ≈ 1.26.',
      'Keep input and validation fixed. Compare simulated time with simulated time. The time your laptop spends running the model answers a separate question.'
    ],
    FIR: [
      'How can a filter smooth a spike?',
      'A finite impulse response (FIR) filter combines a fixed number of recent samples. A tap is one weight paired with one sample.',
      'y[n] = Σ w[k] × x[n − k]',
      'x is input and y is output. n is the current sample number. k counts steps into the past starting at 0. w is the list of weights. Σ (sigma) means add the products for all taps.',
      'Take three input samples 3, 12 and 6. Give each weight 1/3. At n = 2 the newest sample is 6.',
      'Multiply in newest-first order. The contributions are 6/3 = 2, 12/3 = 4 and 3/3 = 1.',
      'Add 2 + 4 + 1 = 7. The spike of 12 has been spread over neighbouring outputs.',
      'Different outputs can read overlapping inputs safely if the input stays unchanged. For a fixed job taking 20 ms on one CU and 8 ms on four, speedup is 20/8 = 2.5 and efficiency is 2.5/4 = 62.5%.'
    ],
    'Multi-GPU': [
      'Why can four GPUs give only a 2.5-fold speedup?',
      'Some work must happen in sequence. Amdahl’s law keeps that time fixed and splits the remaining work evenly.',
      'S = 1 / ((1 − p) + p / N)',
      'S is speedup, p is the fraction of the original time that can be shared, and N is the device count. The original runtime is scaled to 1.',
      'Of a 100 ms job, 20 ms must run in sequence. This leaves p = 80/100 = 0.8.',
      'Split 80 ms equally over four GPUs. The shared part takes 20 ms, plus 20 ms in sequence, giving 40 ms.',
      'Divide 100 by 40 to get 2.5. Even infinitely many devices cannot remove the first 20 ms, so the limit is 5.',
      'This assumes free communication. Count only the extra time that transfers add to the critical path. Strong scaling fixes total work. Weak scaling fixes work per device.'
    ],
    Foundations: [
      'Will faster arithmetic make vector addition faster?',
      'A processor needs both arithmetic capacity and a supply of data. The roofline model asks which one limits useful work.',
      'I = F / D    ·    P ≤ min(Ppeak, B × I)',
      'F counts floating-point operations (FLOPs). D counts bytes moved. I is arithmetic intensity in FLOPs per byte. B is bandwidth in bytes per second. P is the achieved rate and Ppeak is the arithmetic limit.',
      'Add two arrays. For one result read two four-byte numbers and write one. That moves 12 bytes for one addition, so I = 1/12.',
      'At 120 billion bytes per second, the memory limit is 120 × (1/12) = 10 billion additions per second.',
      'If the arithmetic limit is 60 billion per second, take the smaller value, 10 billion. Reusing data could raise this ceiling.',
      'For matrix products, M rows times N columns gives MN outputs. Each combines K pairs. Counting a multiply and an accumulation for every pair gives roughly 2MNK FLOPs.'
    ]
  };

  const numerical = {
    Models: [
      'How long does a dropped ball take to land?',
      'A model keeps the effects needed for a prediction. Ignore air resistance, choose upward as positive and release the ball from rest.',
      'y(t) = y₀ + v₀t − gt²/2',
      't is time in seconds, y is height in metres, and subscript 0 means at launch. v is vertical velocity. g is the positive size of gravity in m/s². The minus sign points it downwards.',
      'Use height 45 m, initial velocity 0 and g ≈ 10 m/s². Substitution gives y(t) = 45 − 5t².',
      'At the floor y = 0. Move 5t² across to get 5t² = 45, then divide by 5 to get t² = 9.',
      'The square roots are +3 and −3. We want the time after release, so the answer is 3 seconds. Check by computing 45 − 5 × 9 = 0.',
      'A prime means rate of change. y′ = v is velocity and y″ = v′ = −g is acceleration. For a bounce, e is the fraction of normal speed kept. At e = 0.6 a downward 10 m/s becomes an upward 6 m/s.'
    ],
    Euler: [
      'How far can you get using just the present slope?',
      'Imagine pausing a changing system, reading its current speed and assuming that speed holds for one short interval. Explicit Euler repeats this estimate.',
      'uₙ₊₁ = uₙ + h × f(tₙ, uₙ)',
      'n numbers the steps. uₙ is the current value at time tₙ. h is the time step. f gives the rate u′. Rate times time is a change, which we add to the old value.',
      'Let u′ = −3u, start at u₀ = 2 and use h = 0.1. The first slope is −3 × 2 = −6.',
      'Multiply by the step to get −0.6. Add to the old value. At time 0.1, u₁ = 2 − 0.6 = 1.4.',
      'Recalculate the slope as −3 × 1.4 = −4.2. At time 0.2, u₂ = 1.4 − 0.42 = 0.98.',
      'For several variables, calculate every slope before changing any value. If height and speed start at 5 m and 3 m/s, h = 0.1 and g = 10, use 5 + 0.1 × 3 = 5.3 m and 3 − 0.1 × 10 = 2 m/s.'
    ],
    Convergence: [
      'What does “second order” buy you?',
      'Repeat a calculation with smaller steps, always ending at the same time. The rate at which the final error falls tells you the order.',
      'E(h) ≈ C × hᵖ    ·    E(h) / E(h/2) ≈ 2ᵖ',
      'E is the magnitude of the error, h is step size, C is a constant for this problem and p is the order. ≈ means approximately equal. The superscript is a power.',
      'Suppose the exact answer is 3. With h = 0.2 you get 3.12. With h = 0.1 you get 3.03. The errors are 0.12 and 0.03.',
      'Divide coarse error by fine error. The result is 4. Since 2² = 4, the observed order is 2. In general use log₂ of the ratio.',
      'Halving again predicts 0.03/4 = 0.0075. Check this with another run. One ratio alone can be misleading.',
      'Euler misses a term proportional to h² in one step. Reaching time T takes T/h steps. For a smooth problem with controlled error growth this leaves a global error proportional to h.'
    ],
    Stability: [
      'Should a shrinking quantity ever grow?',
      'A hot object cools towards room temperature. Let u measure the excess temperature. A negative rate constant makes the exact excess shrink towards zero.',
      'u′ = λu    ·    R = 1 + hλ    ·    |R| ≤ 1',
      'λ (lambda) is the rate constant per unit time. h is the step length. R multiplies the old value each Euler step. Vertical bars give its size without the sign. ≤ means less than or equal to.',
      'Insert the slope λu into Euler. Factor u out of u + hλu to get (1 + hλ)u.',
      'For λ = −8 and h = 0.2, R = 1 − 1.6 = −0.6. Starting at 1 gives −0.6, 0.36, −0.216. The size shrinks but the sign flips.',
      'At h = 0.3 the multiplier becomes −1.4. The size grows. Solve −1 ≤ 1 − 8h ≤ 1 to find 0 ≤ h ≤ 0.25.',
      'At the upper limit R = −1 the size stays fixed. A bounded answer can still describe the physics poorly.'
    ],
    Roots: [
      'How could you estimate √2 without a square-root key?',
      'Look for the input that makes a function zero. Bisection keeps the answer between two endpoints. Newton uses the slope to predict a better guess.',
      'F(x) = x² − 2    ·    x_next = x − F(x)/F′(x)',
      'x is a guess. F(x) is the residual, the amount left over after substitution. F′(x) is the slope at x. For x² − 2 the slope is 2x.',
      'F(1) = −1 and F(2) = 2. The continuous curve crosses zero between them. Try the midpoint 1.5.',
      'F(1.5) = 2.25 − 2 = 0.25. Keep [1, 1.5] for bisection because its ends have opposite signs.',
      'Alternatively take a Newton step from 1.5. Divide 0.25 by the slope 3. Subtract 0.08333 to get 1.41667. Squaring gives about 2.00695, closer to 2.',
      'Avoid dividing by a zero slope. A small residual measures how well the equation is satisfied. Also check how far the guess moved.'
    ],
    'Implicit methods': [
      'How can you use a slope you do not know yet?',
      'Backward Euler asks what endpoint would give a slope consistent with the step. Put a letter in place of the unknown and solve for it.',
      'z = u + h × f(t + h, z)',
      'u is the old state, t is the current time, h is the step length and z is the unknown new state. f gives the slope at the time and state in brackets.',
      'Take u′ = −6u, u = 2 and h = 0.5. The slope at the end will be −6z. Substitute to get z = 2 − 3z.',
      'Add 3z to both sides. Now 4z = 2, so z = 0.5. Check by substitution. The right side gives 2 − 3 × 0.5 = 0.5.',
      'The implicit trapezium rule averages both slopes. Here z = 2 + 0.5 × (−12 − 6z)/2. Collect terms to get 2.5z = −1 and z = −0.4.',
      'For a nonlinear equation move all terms to one side and call the result F(z). A root solver can then find the endpoint.'
    ],
    'Monte Carlo': [
      'Can random dots measure an area?',
      'Scatter points uniformly across a rectangle around a curve. The fraction below the curve estimates the fraction of the rectangle covered.',
      'area estimate = W × H × K / N',
      'W and H are rectangle width and height. N counts all random points and K counts hits. Here the curve stays between zero and H.',
      'For y = x² between 0 and 2, use width 2 and height 4. The box has area 8.',
      'At x = 1.5 the curve reaches 2.25. A dot at height 2 counts as a hit. One at 3 misses.',
      'Suppose 330 of 1,000 points hit. Estimate 8 × 330/1,000 = 2.64. Integration gives 2³/3 ≈ 2.67, a useful independent check.',
      'Typical sampling error scales like 1/√N for independent samples of finite variance. Quadrupling N doubles its square root and roughly halves the error.'
    ],
    'N-body forces': [
      'Which way will one particle pull another?',
      'Gravity pulls a target towards a source. First find the arrow from the target to the source. Its direction matters as much as its length.',
      'd = rⱼ − rᵢ    ·    aᵢ from j = G mⱼ d / ‖d‖³',
      'i labels the target and j the source. r is a position vector, d is displacement and ‖d‖ is its length. G is the gravitational constant, m is mass and a is acceleration.',
      'Place i at (1, 1) and j at (4, 5). Subtract coordinates to get d = (3, 4). Its length is √(3² + 4²) = 5.',
      'Choose units with G = 1 and source mass 10. Cube the length to get 125. Multiply each coordinate by 10/125 to get (0.24, 0.32).',
      'Check the size. √(0.24² + 0.32²) = 0.4, which equals 10/5². One power of distance came from the arrow itself.',
      'Skip self-interactions. Add contributions from every other source before moving anything. Each of N targets has N − 1 partners. Divide by two to count each unordered pair once.'
    ],
    Verlet: [
      'How can two positions predict the next one?',
      'The previous displacement suggests how far an object would coast. Acceleration bends that prediction towards the force.',
      'r_next = r + (r − r_prev) + h²a',
      'r is current position, prev means one step earlier and next means one step later. h is the time between samples and a is current acceleration. h²a has units of distance.',
      'Positions go from 2 m to 2.5 m in 0.2 s. Repeat the displacement of 0.5 m to predict 3 m.',
      'At a = −5 m/s², add 0.2² × (−5) = −0.2 m. The new position is 2.8 m.',
      'Estimate velocity at the middle sample from the two outer positions. Divide 2.8 − 2 by the full time 2 × 0.2 to get 2 m/s.',
      'In an orbit formula a instead means the semi-major axis, half the long diameter of the ellipse. T is one orbit’s duration. G is the gravitational constant and m₁, m₂ are the two masses.'
    ],
    'Short range': [
      'What do the two powers in the energy formula do?',
      'Picture two atoms. Squeezing them together costs energy. At a moderate separation they attract. The Lennard-Jones model combines both effects.',
      'U(r) = 4ε × [(σ/r)¹² − (σ/r)⁶]',
      'r is separation. U is potential energy. ε (epsilon) sets the depth of the energy minimum. σ (sigma) is the distance where U crosses zero. The superscripts mean raise the whole ratio to that power.',
      'Take ε = 1, σ = 1 and r = 2. The ratio is 1/2. Its sixth power is 1/64.',
      'Square that to get the twelfth power, 1/4096. Subtract 1/64 and multiply by 4 to get −252/4096 ≈ −0.0615.',
      'Now halve r to 1. Both powers become 1, so U = 0. Below that distance the twelfth power grows faster and the energy rises sharply.',
      'Force is the negative slope −dU/dr. Zero energy need not mean zero force. Subtracting the energy at the cutoff shifts the graph vertically without changing its slope inside.'
    ],
    'Linked cells': [
      'How can a grid save distance checks?',
      'Group particles by location. If the interaction stops after one cell width, a particle only needs to search its own box and touching boxes.',
      'cell = (floor(x/ℓ), floor(y/ℓ))',
      'x and y are coordinates measured from the grid origin. ℓ (lowercase L) is cell width. floor rounds down to the nearest integer. Cell numbers start at zero.',
      'For width 2 and position (5.1, 3.9), divide both coordinates by 2 to get (2.55, 1.95).',
      'Round down to get cell (2, 1). Check columns 1 to 3 and rows 0 to 2. This gives 3 × 3 = 9 candidate cells in two dimensions.',
      'A candidate at (6.9, 5.7) is in a neighbouring box. Its squared distance is 1.8² + 1.8² = 6.48. That exceeds 2² = 4, so skip it.',
      'The grid gives candidates. Always apply the distance test. For C cells along each side and n particles along each side of each cell, the full square contains C² × n² particles.'
    ],
    'Runge-Kutta': [
      'Why measure more than one slope?',
      'Euler follows the starting slope. Heun takes a trial step, checks the slope there and uses the average. Classical Runge–Kutta (RK4) samples four slopes.',
      'u_next = u + h × (k₁ + 2k₂ + 2k₃ + k₄)/6',
      'u is the starting value, h the step and k₁ to k₄ are rates. In a Butcher tableau c gives the time fraction, A gives the weights for forming trial states and b gives the final weights. Σ means sum over the indicated stages.',
      'Use u′ = u, starting at 1 with h = 0.2. The slope equals the trial value, so k₁ = 1. Half a step is 0.1.',
      'First midpoint gives k₂ = 1 + 0.1 × 1 = 1.1. Rebuild from the start for k₃ = 1 + 0.1 × 1.1 = 1.11. The endpoint gives k₄ = 1 + 0.2 × 1.11 = 1.222.',
      'The weighted sum is 1 + 2.2 + 2.22 + 1.222 = 6.642. Divide by 6 and multiply by 0.2. Add to 1 to obtain 1.2214.',
      'Compare Euler at 1.2 and Heun at 1 + 0.2 × (1 + 1.2)/2 = 1.22. The exact value exp(0.2) is about 1.221403.'
    ],
    'Adaptive stepping': [
      'How much smaller should the next step be?',
      'Two formulas can share slope calculations and predict different endpoints. Their difference estimates local error. If the estimate is too large, retry from the same starting point.',
      'h_new = h × (tol / E)^(1/q)',
      'h is the attempted step, tol the error target and E the estimated error size. q is the power in E ≈ C × hᑫ, with C roughly constant nearby. Raising to 1/q takes the qth root.',
      'Try h = 0.4. The two predictions are 1.208 and 1.200, giving E = 0.008. The target is 0.001, so reject the step.',
      'The ratio 0.001/0.008 is 1/8. With q = 3 take the cube root. Since (1/2)³ = 1/8, multiply 0.4 by 1/2 to get 0.2.',
      'With a safety factor of 0.9 try 0.18. Recalculate the error before accepting. Count the rejected evaluations when comparing cost.',
      'For reference solutions exp(x) means e raised to x, where e ≈ 2.71828. Evaluate sine and cosine in radians. With k = 1 and u₀ = 0 at t = 1, (0.84147 + 0.54030 − 0.36788)/2 ≈ 0.50695.'
    ],
    'Long range': [
      'When can a group stand in for its particles?',
      'From far away, a cluster can look like one object. Barnes–Hut divides space into boxes and decides which ones look small enough to replace.',
      'centre = Σ(mᵢrᵢ) / Σmᵢ    ·    compare s / r with θ',
      'Σ means add over all particles i. mᵢ is mass and rᵢ is position. s is the box size, r is the target’s distance from its centre of mass and θ (theta) is a chosen threshold.',
      'Masses 2 and 6 sit at 0 and 4. Add weighted positions 2 × 0 + 6 × 4 = 24. Divide by total mass 8 to place the replacement at 3.',
      'For box size 5 and target position 23, distance is 20. The ratio 5/20 = 0.25 is below θ = 0.4, so use a single mass of 8.',
      'Move the target to 8. Now 5/5 = 1. Open the box and inspect smaller groups or individual sources.',
      'Open any box containing the target to avoid including its own mass. A smaller threshold generally costs more work because more boxes are opened.'
    ],
    Multipoles: [
      'What information does a distant observer lose?',
      'A multipole expansion describes a distant group in layers. The monopole records total strength, the dipole records directional imbalance and the quadrupole captures more of the shape.',
      'V = 1/(R − d) + 1/(R + d)    ·    V_far ≈ 2/R',
      'Use a simple inverse-distance potential with two unit sources at +d and −d. V is their combined potential and R is the observation position to their right. The far estimate places both at zero.',
      'Let d = 1 and R = 10. The exact sum is 1/9 + 1/11 = 20/99 ≈ 0.20202. The monopole gives 2/10 = 0.2.',
      'Relative error is the absolute difference divided by the exact size. Here it is 1%. Symmetry cancels the dipole because the two source offsets sum to zero.',
      'Move to R = 2. The exact sum becomes 1 + 1/3 = 4/3. The estimate is 1, a 25% error. Near neighbours deserve a direct calculation.',
      'The fast multipole method shares work across targets. It turns a distant source description into a local formula that many nearby targets can evaluate.'
    ]
  };

  // Each row has a label and equal-width cells. Text and position carry the
  // meaning even without colour. A leading + or ! selects an emphasis colour.
  const diagrams = {
    Hardware: ['One instruction · four lanes', [
      ['Lane','0','1','2','3'],['Read','12','30','41','60'],['Apply','!+5','!+5','!+5','!+5'],['Write','+17','+35','+46','+65']
    ], 'Follow a column down to see one thread. Read across to see what happens in parallel.'],
    Residency: ['Inside one 64-thread wave', [
      ['Pass 1','+0–15','','',''],['Pass 2','','+16–31','',''],['Pass 3','','','+32–47',''],['Pass 4','','','','+48–63']
    ], 'A 16-lane unit handles the wave in four batches. Each coloured box shows thread IDs using the same physical lanes on a different pass.'],
    Offload: ['Three blocks covering ten pixels', [
      ['Thread','0','1','2','3'],['Block 0','0','1','2','3'],['Block 1','4','5','6','7'],['Block 2','8','+9','!skip','!skip']
    ], 'Find block 2 and thread 1. Their intersection gives pixel 9. Two threads have no pixel.'],
    Synchronisation: ['Time runs down the page', [
      ['Time','A','B'],['1','Write 7','Compute'],['2','!Wait','Write 9'],['3','+Arrived','+Arrived'],['4','Read 9','Read 7']
    ], 'At the meeting point both writes have finished. Each work-item can now use the other’s value.'],
    ISA: ['A four-byte array in memory', [
      ['Index','0','1','2','+3'],['Start','1000','1004','1008','+1012'],['End','1003','1007','1011','+1015']
    ], 'Index 3 selects four consecutive bytes beginning at 1012.'],
    Pipeline: ['Overlapping three stages', [
      ['Cycle','1','2','3','4','5'],['A','F','!D','+E','',''],['B','','F','!D','+E',''],['C','','','F','!D','+E']
    ], 'F fetches an instruction, D decodes it and E executes it. In cycle 3 all three stages are busy with different jobs.'],
    Divergence: ['Each row is one instruction', [
      ['Lane','0','1','2','3'],...Array(2).fill(['Path A','+A','+A','+A','–']),...Array(4).fill(['Path B','–','–','–','!B'])
    ], 'Count the letters for useful work. A dash means the execution mask switches that lane off.'],
    Memory: ['Where four words land', [
      ['Byte','0','4','8','12','!16'],['Aligned','+A','+B','+C','+D',''],['Shifted','','+A','+B','+C','!D']
    ], 'Each column holds four bytes. Byte 16 begins the next segment. Only the shifted read reaches it.'],
    Caches: ['Four requests for line A', [
      ['Time','1','2','3','4'],['Line','Empty','Busy','+Ready','+Ready'],['Result','!Fetch','!Join','+Hit','+Hit']
    ], 'Data arrives between the second and third requests. The waiting requests share a fetch.'],
    LDS: ['Same column, different row widths', [
      ['Row','0','1','2','3'],['Word','0','32','64','96'],['Bank','!0','!0','!0','!0'],['Padded','0','33','66','99'],['Bank','+0','+1','+2','+3']
    ], 'Read the bank numbers across each highlighted row. Padding changes the spacing of successive addresses.'],
    'Multi-GPU': ['Where the 100 milliseconds go', [
      ['1 GPU','!20','+20','+20','+20','+20'],['GPU 1','!20','+20','','',''],['GPU 2','wait','+20','','',''],['GPU 3','wait','+20','','',''],['GPU 4','wait','+20','','','']
    ], 'The first row is the original run. Below it, the first 20 ms must finish before four chunks can run together.'],
    Euler: ['Two steps from the initial value', [
      ['Time','0','0.1','0.2'],['Value','2','+1.4','+0.98'],['Slope','−6','−4.2','−2.94'],['Change','!−0.6','!−0.42','…']
    ], 'Add the change to the value in the same column. Write the result at the top of the next step.'],
    'Linked cells': ['The search around cell (2, 1)', [
      ['y = 2','+1,2','+2,2','+3,2'],['y = 1','+1,1','!2,1','+3,1'],['y = 0','+1,0','+2,0','+3,0'],['','x = 1','x = 2','x = 3']
    ], 'The orange centre is home. The eight surrounding cells include diagonal neighbours.']
  };

  function diagram(topic) {
    if (topic === 'Hardware') return `<figure class="studyFig">
      <svg viewBox="0 0 300 230" role="img" aria-label="The CPU launches a kernel. A GPU schedules work-groups on compute units. Each group is divided into waves of threads.">
        <g font-size="14" text-anchor="middle" fill="#203329">
          <rect x="39" y="2" width="222" height="31" rx="7" fill="#ffdfa6"/>
          <text x="150" y="22">CPU launches a kernel</text>
          <path d="M150 33v16M145 43l5 6 5-6" stroke="#24583e" fill="none" stroke-width="2"/>
          <rect x="2" y="52" width="296" height="175" rx="10" fill="#e3edf9"/>
          <text x="150" y="73">GPU schedules the work</text>
          ${[0,1].map(i=>`<g transform="translate(${10+i*144},84)">
            <rect width="136" height="134" rx="7" fill="white"/>
            <text x="68" y="21">Compute unit ${i}</text>
            <rect x="6" y="32" width="124" height="95" rx="6" fill="#edf5ee" stroke="#92bca8"/>
            <text x="68" y="52">Work-group ${i}</text>
            ${[0,1].map(j=>`<rect x="13" y="${61+j*32}" width="110" height="26" rx="5" fill="#21614e"/>
              <text x="68" y="${79+j*32}" fill="white">Wave ${j}</text>`).join('')}
          </g>`).join('')}
        </g>
      </svg><figcaption>One possible snapshot. A group of 128 threads splits into two waves of 64 on this example GPU. A compute unit may have space for several groups.</figcaption>
    </figure>` + gridDiagram(topic);
    return gridDiagram(topic);
  }

  function gridDiagram(topic) {
    if (topic === 'N-body forces') return `<figure class="studyFig">
      <svg viewBox="0 0 296 170" role="img" aria-label="A displacement of three right and four up gives a diagonal length of five">
        <path d="M80 146H170V26Z" fill="#e5effb" stroke="#356795" stroke-width="1.8" stroke-dasharray="4 3"/>
        <path d="M80 146L170 26" stroke="#24583e" stroke-width="3"/>
        <path d="M170 26l-15 9 10 8Z" fill="#24583e"/>
        <g font-size="14" fill="#203329"><text x="12" y="154">i (1, 1)</text><text x="179" y="26">j (4, 5)</text><text x="121" y="164">3</text><text x="176" y="91">4</text><text x="45" y="82">length 5</text></g>
      </svg><figcaption>Subtract coordinates to find each side. The diagonal points from target i towards source j.</figcaption></figure>`;
    if (!Object.hasOwn(diagrams,topic)) return '';
    const [title,rows,caption] = diagrams[topic];
    const grid = rows.map(([label,...cells]) => '<div><b>'+label+'</b>'+cells.map(cell=>{
      const accent = cell.startsWith('+') ? 'active' : cell.startsWith('!') ? 'contrast' : '';
      return '<span class="'+accent+'">'+(accent?cell.slice(1):cell)+'</span>';
    }).join('')+'</div>').join('');
    return '<figure class="studyFig"><strong>'+title+'</strong>'+grid+'<figcaption>'+caption+'</figcaption></figure>';
  }

  const extras = {
    LDS: ['Matrix multiplication and the roofline',
      'M × K gives the rows and columns of the left matrix. K × N describes the right one. Match a left row to a right column, multiply corresponding entries and add.',
      'Row [2, 3] and column [4, 5] give 2 × 4 + 3 × 5 = 23. For M = 3, N = 4, K = 2 there are 12 outputs and 24 multiply-accumulate pairs, conventionally 48 floating-point operations.',
      ...gpu.Foundations.slice(2,6)],
    Offload: ['Reusing threads and moving data',
      'A grid stride is the number of threads launched. With 8 threads, thread 2 can visit indices 2, 10 and 18 by adding 8 each time. Stop before the array length.',
      'H2D sends input from host to device. D2H brings results back. A stencil reads nearby values. At the left edge x = 0, a request for x − 1 needs a boundary rule.'],
    Convergence: ['Read the error bound one part at a time',
      'E_next ≤ (1 + hL)E + Ch². E is the previous error size. L bounds how strongly the slope responds to a change in state. C bounds the new one-step error after dividing it by h².',
      'With L = 2, C = 1, h = 0.1 and zero starting error, the first bound is 0.01. The second is 1.2 × 0.01 + 0.01 = 0.022.',
      'After n steps the accumulated bound is Ch × [(1 + hL)ⁿ − 1]/L for L > 0. Insert n = 2 to check 0.1 × (1.44 − 1)/2 = 0.022. T = nh is elapsed time. Replacing the power by exp(LT) gives a looser upper bound.'],
    'Implicit methods': ['Where the cosine terms come from',
      'For f(t,u) = −k(u − cos t), k controls how fast u follows a moving target cos t. cos means cosine with angles in radians.',
      'Substitute the future slope into backward Euler. Expand to get z = u − hkz + hk cos(t+h). Move the z terms together, giving (1 + hk)z = u + hk cos(t+h). Divide both sides by 1 + hk.',
      'For trapezium, give each slope half the weight. With w = hk/2 the same rearrangement gives (1+w)z = (1−w)u + w[cos t + cos(t+h)].'],
    Verlet: ['Velocity Verlet with changing acceleration',
      'Let r = 1, v = 2, h = 0.1 and use spring acceleration a = −r. First move to r_next = 1 + 0.1 × 2 − 0.1²/2 = 1.195.',
      'The new acceleration is −1.195. Average the two accelerations to get −1.0975. Multiply by 0.1 and add to the old speed. The new velocity is 1.89025.'],
    Models: ['What does ω mean in a spring equation?',
      'In y″ = −ω²y, y is distance from equilibrium with a sign for direction. ω (omega) is angular frequency in radians per second. At ω = 3 and y = 2 m the acceleration is −9 × 2 = −18 m/s², back towards equilibrium.'],
    'Runge-Kutta': ['Read a stage in a Butcher tableau',
      'i is the stage you are building. j counts earlier slopes in an explicit method. The entry aᵢⱼ tells you how much of slope j to use in stage i.',
      'For RK4 stage 3, c₃ = 1/2 sets the time t + h/2. Only a₃₂ = 1/2 is nonzero in that row, so evaluate the slope at u + hk₂/2. The b weights for the final average are 1/6, 2/6, 2/6 and 1/6.']
  };

  // Only fixed author text enters diagrams and formulas. Pack text selects
  // an existing topic and is never interpolated into the markup.
  const packs = new Map([['comp3741-gpu',gpu],['comp3741-numerical-methods',numerical]]);
  return (id,topic,card=false,link=text=>text) => {
    const topics=packs.get(id);
    if(!topics || !Object.hasOwn(topics,topic))return '';
    const [title,intro,formula,key,...steps]=topics[topic];
    const takeaway=steps.pop();
    const more=Object.hasOwn(extras,topic)?extras[topic]:null;
    const body=`<section class="tutorial"><h3>${title}</h3><p>${link(intro)}</p>
      <div class="mathKey"><div>${formula.replace(/_(next|prev|new|far)/g,'<sub>$1</sub>').replace('^(1/q)','<sup>1/q</sup>').replace('Ppeak','P<sub>peak</sub>')}</div>${link(key)}</div>
      ${diagram(topic)}
      <ol>${steps.map(step=>'<li>'+link(step)+'</li>').join('')}</ol>
      <p class="takeaway">${link(takeaway)}</p>
      ${more?'<details><summary>'+more[0]+'</summary>'+more.slice(1).map(s=>'<p>'+link(s)+'</p>').join('')+'</details>':''}</section>`;
    return card?'<details class="cardHelp"><summary>Symbols &amp; worked example · '+topic+'</summary>'+body+'</details>':body;
  };
})();

// Match mathematical notation in the current explanation, never an unrevealed question.
const notationHelp = (() => {
  const keys=new Map([
    ['comp3741-gpu',[
      [/⌈|⌉/,'⌈x⌉ rounds up to a whole number. Even one leftover item needs another wave or block.'],
      [/⌊|⌋/,'⌊x⌋ rounds down. Only whole groups that fit count.'],
      [/\bKiB\b/,'KiB means 1,024 bytes. Multiply by 1,024 before comparing with a budget in bytes.'],
      [/\b(?:[xy] × W|yW|W × y)/,'W counts columns in a row. x counts across and y counts down, both starting at zero.'],
      [/\bT[²³]|T × T/,'T is the tile side length. T² counts elements. The extra T in T³ counts products per output.'],
      [/[GT]FLOP/,'G means a billion and T means a trillion. 1 TFLOP/s equals 1,000 GFLOP/s.'],
      [/2\s*×?\s*M\s*×?\s*N\s*×?\s*K/,'M × N counts outputs. Each uses K pairs of values. Count a multiply and an addition per pair.'],
      [/\b1\s*\/\s*f\b/,'f is the fraction that must run in sequence. With parallel fraction p, f = 1 − p.'],
      [/lgkmcnt/i,'The first letter is a lowercase L. A zero in parentheses means wait until that counter is empty.'],
      [/\b(?:AOT|JIT)\b/,'AOT expands to ahead of time. JIT expands to just in time. Both describe when code is translated.']
    ]],
    ['comp3741-numerical-methods',[
      [/[uy]″/,'A double prime means take the rate of change twice. For height y, y′ is velocity and y″ is acceleration.'],
      [/F′/,'F′ is the slope of F at the current guess. In Newton’s method the residual divided by this slope is the correction.'],
      [/λ/,'λ (lambda) is the rate constant. hλ means step length multiplied by that rate. abs(λ) ignores its sign.'],
      [/‖d‖/,'Double bars give a vector’s length. Cube the length in the denominator and keep the direction in the numerator.'],
      [/Σ/,'Σ means add up the terms. A small index such as i labels which particle or stage to use in each term.'],
      [/hᑫ|\^\(1\/q\)/,'q is the exponent of step size in the error estimate. A power of 1/q undoes that exponent.'],
      [/exp\(/,'exp(x) means e raised to the power x, with e about 2.71828. exp(−x) equals 1/exp(x).'],
      [/\b(?:hk|kh)\b|cos t/,'k is a rate constant and t is time. hk means h times k. Use radians for cos and sin.'],
      [/\bCh²|\bhL\b/,'C bounds the size of the step defect divided by h². L limits how much a changed state can change the slope.'],
      [/2\^\(1\/6\)/,'2^(1/6) is the sixth root of 2, about 1.122. Multiply this by σ to get the separation of minimum energy.'],
      [/\b[urvayx]_next\b/,'The suffix “next” means one step later. A subscript 0 marks the starting value.'],
      [/\bO\(N/,'O describes how the amount of work grows for large particle counts N. It leaves out constant factors.'],
      [/\bπ|2π/,'π is about 3.14159. One full turn is 2π radians. √ means take the positive square root here.']
    ]]
  ]);
  return (id,value)=>{
    const matches=keys.get(id)?.filter(([pattern])=>pattern.test(value));
    return matches?.length?'<div class="symbolNote"><strong>Reading the notation</strong> '+matches.map(([,text])=>text).join(' ')+'</div>':'';
  };
})();
