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

	"github.com/aws/aws-sdk-go-v2/service/sqs"
	sqstypes "github.com/aws/aws-sdk-go-v2/service/sqs/types"

	"github.com/brusnyak/domovyk/internal/inventory"
)

func scanSQSQueues(ctx context.Context, c SQSAPI, region string, inv *inventory.Inventory) {
	cov := inventory.ServiceCoverage{Attempted: true}
	input := &sqs.ListQueuesInput{}
	svcCtx, cancel := context.WithTimeout(ctx, defaultTimeout)
	defer cancel()

	for {
		page, err := c.ListQueues(svcCtx, input)
		if err != nil {
			cov.FirstError = fmt.Sprintf("list sqs queues: %v", err)
			inv.Manifest.Services[KeySQSQueue] = cov
			return
		}
		for _, url := range page.QueueUrls {
			name := url[strings.LastIndex(url, "/")+1:]
			res := inventory.Resource{
				ID:      name,
				Service: "sqs",
				Type:    "queue",
				Region:  region,
				State:   "active",
				Details: map[string]string{
					"url":  url,
					"fifo": fmt.Sprintf("%t", strings.HasSuffix(name, ".fifo")),
				},
			}
			// Attributes are best effort: a denied GetQueueAttributes keeps the queue listed.
			if a, aerr := c.GetQueueAttributes(svcCtx, &sqs.GetQueueAttributesInput{
				QueueUrl:       &url,
				AttributeNames: []sqstypes.QueueAttributeName{sqstypes.QueueAttributeNameAll},
			}); aerr == nil && a != nil {
				res.Arn = a.Attributes["QueueArn"]
				res.Details["approx_messages"] = a.Attributes["ApproximateNumberOfMessages"]
				res.Details["visibility_timeout"] = a.Attributes["VisibilityTimeout"]
			}
			inv.Resources = append(inv.Resources, res)
			cov.ResourceCount++
		}
		if page.NextToken == nil || *page.NextToken == "" {
			cov.PaginationComplete = true
			break
		}
		input.NextToken = page.NextToken
	}
	cov.Completed = true
	inv.Manifest.Services[KeySQSQueue] = cov
}
