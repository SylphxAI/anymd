//! The conversion state machine. Keep diagnostic formatting outside the transition.

#[derive(Clone, Copy, PartialEq, Eq)]
pub(super) enum Resource {
    Output,
    Inflated,
}

#[derive(Default)]
pub(super) struct Budget {
    pub(super) output: usize,
    pub(super) inflated: usize,
    pub(super) failure: Option<Resource>,
}

impl Budget {
    pub(super) fn charge(&mut self, bytes: usize, output: bool, out_cap: usize, in_cap: usize) {
        if self.failure.is_some() {
            return;
        }
        let (used, limit, resource) = if output {
            (&mut self.output, out_cap, Resource::Output)
        } else {
            (&mut self.inflated, in_cap, Resource::Inflated)
        };
        if bytes > limit.saturating_sub(*used) {
            self.failure = Some(resource);
        } else {
            *used += bytes;
        }
    }
}
