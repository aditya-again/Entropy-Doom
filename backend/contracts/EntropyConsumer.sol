// SPDX-License-Identifier: MIT
pragma solidity ^0.8.17;

/**
 * Minimal Pyth Entropy consumer scaffold
 *
 * This contract is intended as a lightweight consumer that requests randomness
 * from an on-chain Pyth Entropy contract and emits an event when the entropy
 * callback is invoked by the provider. Compile & deploy this contract and set
 * its address in backend env var PYTH_CONSUMER_CONTRACT to enable end-to-end
 * flows in the backend.
 */

interface IEntropyV2 {
    function getFeeV2() external view returns (uint256);
    function requestV2() external payable returns (uint64);
}

contract EntropyConsumer {
    IEntropyV2 public entropy;

    event RandomnessFulfilled(uint64 indexed sequenceNumber, bytes32 randomNumber);
    event RequestedSequence(uint64 indexed sequenceNumber);

    constructor(address entropyAddress) {
        entropy = IEntropyV2(entropyAddress);
    }

    // Caller must supply the required fee as msg.value. The contract will call
    // entropy.requestV2 with that fee and emit the sequence number returned.
    function requestRandomNumber() external payable returns (uint64) {
        uint256 fee = entropy.getFeeV2();
        require(msg.value >= fee, "insufficient fee");
        uint64 seq = entropy.requestV2{ value: fee }();
        emit RequestedSequence(seq);
        return seq;
    }

    // Called by the Pyth provider when randomness is ready. Only the entropy
    // contract should be able to call this, so we guard by require(msg.sender).
    function entropyCallback(uint64 sequenceNumber, address /*provider*/, bytes32 randomNumber) external {
        require(msg.sender == address(entropy), "caller-not-entropy");
        emit RandomnessFulfilled(sequenceNumber, randomNumber);
    }

    // Returns the configured entropy contract address
    function getEntropy() external view returns (address) {
        return address(entropy);
    }

    receive() external payable {}
}
