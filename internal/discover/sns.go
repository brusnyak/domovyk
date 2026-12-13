/*
 * Copyright 2026 Yegor
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

package discover

import (
	"context"
	"fmt"
	"strings"

	"github.com/aws/aws-sdk-go-v2/service/sns"

	"github.com/brusnyak/domovyk/internal/inventory"
)

func scanSNSTopics(ctx context.Context, c SNSAPI, region string, inv *inventory.Inventory) {
	cov := inventory.ServiceCoverage{Attempted: true}
	input := &sns.ListTopicsInput{}
	svcCtx, cancel := context.WithTimeout(ctx, defaultTimeout)
	defer cancel()

	for {
		page, err := c.ListTopics(svcCtx, input)
		if err != nil {
			cov.FirstError = fmt.Sprintf("list sns topics: %v", err)
			inv.Manifest.Services[KeySNSTopic] = cov
			return
		}
		for _, t := range page.Topics {
			arn := strVal(t.TopicArn)
			inv.Resources = append(inv.Resources, inventory.Resource{
				ID:      arn[strings.LastIndex(arn, ":")+1:],
				Service: "sns",
				Type:    "topic",
				Region:  region,
				State:   "active",
				Arn:     arn,
				Details: map[string]string{
					"fifo": fmt.Sprintf("%t", strings.HasSuffix(arn, ".fifo")),
				},
			})
			cov.ResourceCount++
		}
		if page.NextToken == nil || *page.NextToken == "" {
			cov.PaginationComplete = true
			break
		}
		input.NextToken = page.NextToken
	}
	cov.Completed = true
	inv.Manifest.Services[KeySNSTopic] = cov
}
