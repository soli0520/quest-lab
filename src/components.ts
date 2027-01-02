/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { defineComponents } from '@iwsdk/core';
import { AgentState } from './agent/state.js';
import { blockComponents } from './blocks/index.js';
import { EchoGame } from './echo/state.js';
import { WishGame } from './wish/state.js';

export default defineComponents([...blockComponents, AgentState, WishGame, EchoGame]);
