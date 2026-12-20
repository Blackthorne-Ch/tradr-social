#![allow(unexpected_cfgs)]

use anchor_lang::prelude::*;
use anchor_lang::system_program;

declare_id!("8NdwCHCwvLQApeF7X5C1q1ba8YWUGW4MZPg2r26c2ZT");

pub const MAX_WINNERS: usize = 10;
const MAX_SECONDS_AHEAD: i64 = 30 * 24 * 60 * 60;
const OPEN: u8 = 0;
const FINALIZED: u8 = 1;
const REFUNDED: u8 = 2;

#[program]
pub mod tradr_tape_escrow {
    use super::*;

    /// No deposits by competitors. A sponsor creates a unique edition and fixes trust/deadlines.
    pub fn initialize(
        ctx: Context<Initialize>,
        edition_id: u64,
        authority: Pubkey,
        closes_at: i64,
        finalize_before: i64,
    ) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        let ceiling = now
            .checked_add(MAX_SECONDS_AHEAD)
            .ok_or(VaultError::Arithmetic)?;
        require!(
            now < closes_at && closes_at < finalize_before && finalize_before <= ceiling,
            VaultError::InvalidSchedule
        );
        require_keys_neq!(authority, Pubkey::default(), VaultError::InvalidAuthority);
        require_keys_neq!(
            authority,
            ctx.accounts.sponsor.key(),
            VaultError::InvalidAuthority
        );
        require_keys_neq!(
            authority,
            ctx.accounts.vault.key(),
            VaultError::InvalidAuthority
        );

        ctx.accounts.vault.set_inner(Vault {
            edition_id,
            sponsor: ctx.accounts.sponsor.key(),
            authority,
            closes_at,
            finalize_before,
            bump: ctx.bumps.vault,
            status: OPEN,
            funded: 0,
            paid: 0,
            winners_len: 0,
            winners: [Pubkey::default(); MAX_WINNERS],
            claimed_mask: 0,
            ranking_digest: [0; 32],
        });
        Ok(())
    }

    pub fn fund(ctx: Context<Fund>, lamports: u64) -> Result<()> {
        let vault = &ctx.accounts.vault;
        require!(
            vault.status == OPEN && Clock::get()?.unix_timestamp < vault.closes_at,
            VaultError::FundingClosed
        );
        require!(lamports > 0, VaultError::ZeroAmount);
        let funded = vault
            .funded
            .checked_add(lamports)
            .ok_or(VaultError::Arithmetic)?;
        system_program::transfer(
            CpiContext::new(
                ctx.accounts.system_program.to_account_info(),
                system_program::Transfer {
                    from: ctx.accounts.sponsor.to_account_info(),
                    to: ctx.accounts.vault.to_account_info(),
                },
            ),
            lamports,
        )?;
        ctx.accounts.vault.funded = funded;
        Ok(())
    }

    pub fn finalize(
        ctx: Context<Finalize>,
        ranked_winners: Vec<Pubkey>,
        ranking_digest: [u8; 32],
    ) -> Result<()> {
        let vault_key = ctx.accounts.vault.key();
        let vault = &mut ctx.accounts.vault;
        vault.finalize_at(
            Clock::get()?.unix_timestamp,
            &ranked_winners,
            ranking_digest,
            vault_key,
        )
    }

    /// Requires the immutable winning wallet to sign and pay only to that same account.
    pub fn claim(ctx: Context<Claim>, rank_index: u8) -> Result<()> {
        let vault_info = ctx.accounts.vault.to_account_info();
        let winner_info = ctx.accounts.winner.to_account_info();
        let vault = &mut ctx.accounts.vault;
        let (amount, bit) = vault.claim_quote(rank_index, ctx.accounts.winner.key())?;
        let new_paid = vault
            .paid
            .checked_add(amount)
            .ok_or(VaultError::Arithmetic)?;
        require!(new_paid <= vault.funded, VaultError::Arithmetic);
        // Solana transactions are atomic, including the funds transfer and claim bookkeeping.
        transfer_from_vault(&vault_info, &winner_info, amount)?;
        vault.claimed_mask |= bit;
        vault.paid = new_paid;
        Ok(())
    }

    /// Only for a never-finalized edition, after the fixed deadline, to the original sponsor.
    pub fn refund_unfinalized(ctx: Context<RefundUnfinalized>) -> Result<()> {
        let vault_info = ctx.accounts.vault.to_account_info();
        let sponsor_info = ctx.accounts.sponsor.to_account_info();
        let vault = &mut ctx.accounts.vault;
        vault.can_refund(Clock::get()?.unix_timestamp)?;
        if vault.funded != 0 {
            transfer_from_vault(&vault_info, &sponsor_info, vault.funded)?;
        }
        // Keep the PDA and its audit state; no close or recreation instruction.
        vault.status = REFUNDED;
        Ok(())
    }
}

fn transfer_from_vault(vault: &AccountInfo, recipient: &AccountInfo, amount: u64) -> Result<()> {
    require_keys_neq!(*vault.key, *recipient.key, VaultError::InvalidRecipient);
    let next = vault
        .lamports()
        .checked_sub(amount)
        .ok_or(VaultError::Arithmetic)?;
    require!(
        next >= Rent::get()?.minimum_balance(vault.data_len()),
        VaultError::InsufficientVault
    );
    let recipient_next = recipient
        .lamports()
        .checked_add(amount)
        .ok_or(VaultError::Arithmetic)?;
    **vault.try_borrow_mut_lamports()? = next;
    **recipient.try_borrow_mut_lamports()? = recipient_next;
    Ok(())
}

#[derive(Accounts)]
#[instruction(edition_id: u64)]
pub struct Initialize<'info> {
    #[account(mut)]
    pub sponsor: Signer<'info>,
    #[account(
        init, payer = sponsor, space = 8 + Vault::INIT_SPACE,
        seeds = [b"tradr-tape-vault", sponsor.key().as_ref(), &edition_id.to_le_bytes()],
        bump
    )]
    pub vault: Account<'info, Vault>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct Fund<'info> {
    #[account(mut)]
    pub sponsor: Signer<'info>,
    #[account(
        mut, has_one = sponsor,
        seeds = [b"tradr-tape-vault", vault.sponsor.as_ref(), &vault.edition_id.to_le_bytes()],
        bump = vault.bump
    )]
    pub vault: Account<'info, Vault>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct Finalize<'info> {
    pub authority: Signer<'info>,
    #[account(
        mut, has_one = authority,
        seeds = [b"tradr-tape-vault", vault.sponsor.as_ref(), &vault.edition_id.to_le_bytes()],
        bump = vault.bump
    )]
    pub vault: Account<'info, Vault>,
}

#[derive(Accounts)]
pub struct Claim<'info> {
    #[account(mut)]
    pub winner: Signer<'info>,
    #[account(
        mut,
        seeds = [b"tradr-tape-vault", vault.sponsor.as_ref(), &vault.edition_id.to_le_bytes()],
        bump = vault.bump
    )]
    pub vault: Account<'info, Vault>,
}

#[derive(Accounts)]
pub struct RefundUnfinalized<'info> {
    #[account(mut)]
    pub sponsor: Signer<'info>,
    #[account(
        mut, has_one = sponsor,
        seeds = [b"tradr-tape-vault", vault.sponsor.as_ref(), &vault.edition_id.to_le_bytes()],
        bump = vault.bump
    )]
    pub vault: Account<'info, Vault>,
}

#[account]
#[derive(InitSpace)]
pub struct Vault {
    pub edition_id: u64,
    pub sponsor: Pubkey,
    pub authority: Pubkey,
    pub closes_at: i64,
    pub finalize_before: i64,
    pub bump: u8,
    pub status: u8,
    pub funded: u64,
    pub paid: u64,
    pub winners_len: u8,
    pub winners: [Pubkey; MAX_WINNERS],
    pub claimed_mask: u16,
    pub ranking_digest: [u8; 32],
}

impl Vault {
    fn finalize_at(
        &mut self,
        now: i64,
        winners: &[Pubkey],
        ranking_digest: [u8; 32],
        vault_key: Pubkey,
    ) -> Result<()> {
        require!(self.status == OPEN, VaultError::WrongState);
        require!(
            self.closes_at <= now && now < self.finalize_before,
            VaultError::FinalizationClosed
        );
        require!(
            !winners.is_empty() && winners.len() <= MAX_WINNERS,
            VaultError::WinnerCount
        );
        require!(
            self.funded >= winners.len() as u64,
            VaultError::InsufficientPrize
        );
        require!(ranking_digest != [0; 32], VaultError::MissingDigest);
        for (index, key) in winners.iter().enumerate() {
            require!(
                *key != Pubkey::default()
                    && *key != vault_key
                    && *key != self.sponsor
                    && *key != self.authority,
                VaultError::InvalidRecipient
            );
            require!(!winners[..index].contains(key), VaultError::DuplicateWinner);
        }
        self.winners[..winners.len()].copy_from_slice(winners);
        self.winners_len = winners.len() as u8;
        self.ranking_digest = ranking_digest;
        self.status = FINALIZED;
        Ok(())
    }

    fn claim_quote(&self, rank_index: u8, winner: Pubkey) -> Result<(u64, u16)> {
        require!(self.status == FINALIZED, VaultError::WrongState);
        let rank = usize::from(rank_index);
        require!(
            rank < usize::from(self.winners_len) && rank < MAX_WINNERS,
            VaultError::InvalidRank
        );
        require_keys_eq!(self.winners[rank], winner, VaultError::InvalidRecipient);
        let bit = 1u16 << rank;
        require!(self.claimed_mask & bit == 0, VaultError::AlreadyClaimed);
        Ok((prize_share(self.funded, self.winners_len, rank_index)?, bit))
    }

    fn can_refund(&self, now: i64) -> Result<()> {
        require!(self.status == OPEN, VaultError::WrongState);
        require!(now >= self.finalize_before, VaultError::FinalizationClosed);
        Ok(())
    }
}

fn prize_share(total: u64, winners: u8, rank: u8) -> Result<u64> {
    require!(
        winners > 0 && usize::from(winners) <= MAX_WINNERS && rank < winners,
        VaultError::InvalidRank
    );
    let count = u64::from(winners);
    let base = total / count;
    let remainder = total % count;
    base.checked_add(u64::from(u64::from(rank) < remainder))
        .ok_or_else(|| error!(VaultError::Arithmetic))
}

#[error_code]
pub enum VaultError {
    #[msg("Edition dates are outside the allowed schedule.")]
    InvalidSchedule,
    #[msg("Finalization authority is not allowed.")]
    InvalidAuthority,
    #[msg("Edition funding is closed.")]
    FundingClosed,
    #[msg("Deposit amount must be positive.")]
    ZeroAmount,
    #[msg("Edition state does not allow this action.")]
    WrongState,
    #[msg("Action is outside its finalization or refund window.")]
    FinalizationClosed,
    #[msg("Expected one to ten unique winners.")]
    WinnerCount,
    #[msg("Prize balance cannot provide at least one lamport per winner.")]
    InsufficientPrize,
    #[msg("A nonempty ranking digest is required.")]
    MissingDigest,
    #[msg("Recipient does not match the authorized wallet.")]
    InvalidRecipient,
    #[msg("Winner wallets must be unique.")]
    DuplicateWinner,
    #[msg("Winner rank is out of range.")]
    InvalidRank,
    #[msg("This winning rank already claimed.")]
    AlreadyClaimed,
    #[msg("The vault does not have enough funds above its rent reserve.")]
    InsufficientVault,
    #[msg("Arithmetic invariant failed.")]
    Arithmetic,
}

#[cfg(test)]
mod tests {
    use super::*;

    fn fixture(total: u64) -> Vault {
        Vault {
            edition_id: 1,
            sponsor: Pubkey::new_unique(),
            authority: Pubkey::new_unique(),
            closes_at: 20,
            finalize_before: 30,
            bump: 254,
            status: OPEN,
            funded: total,
            paid: 0,
            winners_len: 0,
            winners: [Pubkey::default(); MAX_WINNERS],
            claimed_mask: 0,
            ranking_digest: [0; 32],
        }
    }

    #[test]
    fn split_conserves_every_lamport_even_at_u64_max() {
        for n in 1u8..=10 {
            for total in [u64::from(n), 11, 999, 13_337, u64::MAX] {
                let s: Vec<u64> = (0..n).map(|i| prize_share(total, n, i).unwrap()).collect();
                assert_eq!(
                    s.iter().map(|&x| u128::from(x)).sum::<u128>(),
                    u128::from(total)
                );
                assert!(s.windows(2).all(|p| p[0] >= p[1] && p[0] - p[1] <= 1));
            }
        }
        assert!(prize_share(1, 0, 0).is_err());
        assert!(prize_share(1, 1, 1).is_err());
    }

    #[test]
    fn schedule_is_non_overlapping_and_finalization_is_one_shot() {
        let w = Pubkey::new_unique();
        let key = Pubkey::new_unique();
        let mut v = fixture(10);
        assert!(v.finalize_at(19, &[w], [1; 32], key).is_err());
        assert!(v.finalize_at(30, &[w], [1; 32], key).is_err());
        assert!(v.can_refund(29).is_err());
        assert!(v.can_refund(30).is_ok());
        v.finalize_at(20, &[w], [1; 32], key).unwrap();
        assert!(v
            .finalize_at(21, &[Pubkey::new_unique()], [2; 32], key)
            .is_err());
        assert!(v.can_refund(100).is_err());
        assert_eq!(v.ranking_digest, [1; 32]);
        assert_eq!(v.winners[0], w);
    }

    #[test]
    fn invalid_ranking_does_not_change_open_state() {
        let mut v = fixture(4);
        let a = Pubkey::new_unique();
        let b = Pubkey::new_unique();
        let key = Pubkey::new_unique();
        let s = v.sponsor;
        let auth = v.authority;
        for invalid in [
            vec![],
            vec![a, a],
            vec![Pubkey::default()],
            vec![s],
            vec![auth],
            vec![key],
        ] {
            assert!(v.finalize_at(25, &invalid, [1; 32], key).is_err());
        }
        assert!(v.finalize_at(25, &[a, b], [0; 32], key).is_err());
        assert_eq!(v.status, OPEN);
        assert_eq!(v.winners_len, 0);
        v.funded = 1;
        assert!(v.finalize_at(25, &[a, b], [1; 32], key).is_err());
    }

    #[test]
    fn each_rank_matches_one_wallet_and_one_claim() {
        let mut v = fixture(11);
        let a = Pubkey::new_unique();
        let b = Pubkey::new_unique();
        assert!(v.claim_quote(0, a).is_err());
        v.finalize_at(25, &[a, b], [1; 32], Pubkey::new_unique())
            .unwrap();
        assert!(v.claim_quote(255, a).is_err());
        assert!(v.claim_quote(0, b).is_err());
        let (payout_a, bit_a) = v.claim_quote(0, a).unwrap();
        assert_eq!(payout_a, 6);
        v.claimed_mask |= bit_a;
        v.paid += payout_a;
        assert!(v.claim_quote(0, a).is_err());
        assert_eq!(v.claim_quote(1, b).unwrap().0, 5);
    }
}
