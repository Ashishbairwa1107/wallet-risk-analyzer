// SPDX-License-Identifier: MIT
pragma solidity ^0.7.6;

contract VulnerableVaultFixture {
    address public owner;
    mapping(address => uint256) public balances;
    bool public paused;

    constructor() {
        owner = msg.sender;
    }

    modifier onlyOwner() {
        require(msg.sender == owner, "Not owner");
        _;
    }

    function initialize(address _owner) public {
        owner = _owner;
    }

    function deposit() external payable {
        balances[msg.sender] += msg.value;
    }

    // Reentrancy: external call before state update
    function withdraw(uint256 amount) external {
        require(balances[msg.sender] >= amount, "Insufficient");
        (bool ok, ) = msg.sender.call{value: amount}("");
        require(ok, "Transfer failed");
        balances[msg.sender] -= amount;
    }

    // Unchecked low-level call
    function unsafeSend(address payable target, uint256 amount) external onlyOwner {
        target.call{value: amount}("");
    }

    // Missing access control on sensitive sweep
    function sweep(address payable recipient) external {
        recipient.transfer(address(this).balance);
    }

    // tx.origin authorization
    function authByOrigin(address target) external {
        require(tx.origin == target, "Origin mismatch");
        owner = target;
    }

    // Weak randomness + timestamp dependency
    function drawWinner(uint256 modulo) external returns (uint256) {
        require(block.timestamp > 1700000000, "Too early");
        uint256 pick = uint256(keccak256(abi.encodePacked(block.timestamp, block.difficulty))) % modulo;
        balances[msg.sender] += pick;
        return pick;
    }

    // Signature without nonce/deadline/chainId
    function verifySig(bytes32 hash, uint8 v, bytes32 r, bytes32 s) external returns (address) {
        address signer = ecrecover(hash, v, r, s);
        balances[signer] += 1;
        return signer;
    }

    // Privileged pause & selfdestruct
    function pause() external onlyOwner {
        paused = true;
    }

    function destroy(address payable to) external onlyOwner {
        selfdestruct(to);
    }
}
