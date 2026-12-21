import Std
structure Budget where
  output : Nat
  inflated : Nat
  failure : Nat
  deriving Repr

def charge (s : Budget) (outCap inCap n : Nat) (out : Bool) : Budget :=
  if s.failure ≠ 0 then s
  else if out then
    if s.output + n ≤ outCap then {s with output := s.output + n}
    else {s with failure := 1}
  else if s.inflated + n ≤ inCap then {s with inflated := s.inflated + n}
    else {s with failure := 2}

def Bounded (s : Budget) (a b : Nat) := s.output ≤ a ∧ s.inflated ≤ b

theorem bounded (s : Budget) (a b n : Nat) (o : Bool) (h : Bounded s a b) :
    Bounded (charge s a b n o) a b := by
  unfold Bounded at *
  unfold charge
  repeat' split
  all_goals simp_all

theorem sticky (s : Budget) (a b n : Nat) (o : Bool) (h : s.failure ≠ 0) :
    charge s a b n o = s := by simp [charge, h]

theorem atomic (s : Budget) (a b n : Nat) (o : Bool)
    (h : (charge s a b n o).failure ≠ 0) :
    (charge s a b n o).output = s.output ∧ (charge s a b n o).inflated = s.inflated := by
  unfold charge at *
  repeat' split
  all_goals simp_all

theorem admitted (s : Budget) (a b n : Nat) (o : Bool) :
    (charge s a b n o).failure = 0 ↔
    s.failure = 0 ∧ (if o then s.output + n ≤ a else s.inflated + n ≤ b) := by
  unfold charge
  repeat' split
  all_goals simp_all
#print axioms bounded
#print axioms sticky
#print axioms atomic
#print axioms admitted
