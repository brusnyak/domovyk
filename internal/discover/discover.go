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
	"time"

	"github.com/aws/aws-sdk-go-v2/config"
	"github.com/aws/aws-sdk-go-v2/service/cloudfront"
	"github.com/aws/aws-sdk-go-v2/service/dynamodb"
	"github.com/aws/aws-sdk-go-v2/service/ec2"
	"github.com/aws/aws-sdk-go-v2/service/ecs"
	"github.com/aws/aws-sdk-go-v2/service/eks"
	elbv2 "github.com/aws/aws-sdk-go-v2/service/elasticloadbalancingv2"
	"github.com/aws/aws-sdk-go-v2/service/iam"
	"github.com/aws/aws-sdk-go-v2/service/lambda"
	"github.com/aws/aws-sdk-go-v2/service/rds"
	"github.com/aws/aws-sdk-go-v2/service/route53"
	"github.com/aws/aws-sdk-go-v2/service/s3"
	"github.com/aws/aws-sdk-go-v2/service/sns"
	"github.com/aws/aws-sdk-go-v2/service/sqs"
	"github.com/aws/aws-sdk-go-v2/service/sts"

	"github.com/brusnyak/domovyk/internal/inventory"
)

// defaultTimeout bounds each AWS service scan so a hung account can't block forever.
const defaultTimeout = 2 * time.Minute

// Options controls discovery behaviour.
// Credentials come from the AWS SDK default credential chain
// (env, shared config ~/.aws, assume-role, IMDS). Named profile is optional.
// Secret keys must never be passed on the command line.
type Options struct {
	Region  string
	Profile string
}

// Discover reads a read-only inventory of AWS resources.
// ctx must be non-nil; it is used for every SDK call and bounds the whole scan.
func Discover(ctx context.Context, opts Options) (*inventory.Inventory, error) {
	if ctx == nil {
		return nil, fmt.Errorf("context is required")
	}

	loadOpts := []func(*config.LoadOptions) error{
		config.WithRegion(opts.Region),
	}
	if opts.Profile != "" {
		loadOpts = append(loadOpts, config.WithSharedConfigProfile(opts.Profile))
	}
	cfg, err := config.LoadDefaultConfig(ctx, loadOpts...)
	if err != nil {
		return nil, fmt.Errorf("load aws config: %w", err)
	}

	inv := inventory.NewInventory(opts.Region)

	// Account identity (best effort; a failed STS call does not abort discovery).
	accountID, _ := accountIdentity(ctx, sts.NewFromConfig(cfg))
	inv.Manifest.AccountID = accountID
	inv.Manifest.Regions = []string{opts.Region}

	scanAll(ctx, clients{
		ec2:        ec2.NewFromConfig(cfg),
		rds:        rds.NewFromConfig(cfg),
		s3:         s3.NewFromConfig(cfg),
		eks:        eks.NewFromConfig(cfg),
		lambda:     lambda.NewFromConfig(cfg),
		iam:        iam.NewFromConfig(cfg),
		elbv2:      elbv2.NewFromConfig(cfg),
		route53:    route53.NewFromConfig(cfg),
		cloudfront: cloudfront.NewFromConfig(cfg),
		sqs:        sqs.NewFromConfig(cfg),
		sns:        sns.NewFromConfig(cfg),
		dynamodb:   dynamodb.NewFromConfig(cfg),
		ecs:        ecs.NewFromConfig(cfg),
	}, opts.Region, inv)

	inv.CountResources()
	return inv, nil
}

// Manifest keys, one per discovered service type. Each must have a row in
// map/domovyk-map.yaml (see ServiceRowIDs and TestEveryServiceTypeHasMapRow).
const (
	KeyEC2Instance            = "ec2_instance"
	KeyEBSVolume              = "ebs_volume"
	KeyRDSInstance            = "rds_instance"
	KeyS3Bucket               = "s3_bucket"
	KeyEKSCluster             = "eks_cluster"
	KeyLambdaFunction         = "lambda_function"
	KeyIAMRole                = "iam_role"
	KeyVPCSubnet              = "vpc_subnet"
	KeyVPCSecurityGroup       = "vpc_security_group"
	KeyELBv2LoadBalancer      = "elbv2_load_balancer"
	KeyRoute53HostedZone      = "route53_hosted_zone"
	KeyCloudFrontDistribution = "cloudfront_distribution"
	KeySQSQueue               = "sqs_queue"
	KeySNSTopic               = "sns_topic"
	KeyDynamoDBTable          = "dynamodb_table"
	KeyECSCluster             = "ecs_cluster"
	KeyECSService             = "ecs_service"
)

// ServiceRowIDs maps every manifest key to its row id in map/domovyk-map.yaml.
var ServiceRowIDs = map[string]string{
	KeyEC2Instance:            "aws-ec2-instance",
	KeyEBSVolume:              "aws-ebs-volume",
	KeyRDSInstance:            "aws-rds-postgresql",
	KeyS3Bucket:               "aws-s3-bucket",
	KeyEKSCluster:             "aws-eks",
	KeyLambdaFunction:         "aws-lambda",
	KeyIAMRole:                "aws-iam-role",
	KeyVPCSubnet:              "aws-vpc-subnet",
	KeyVPCSecurityGroup:       "aws-vpc-security-group",
	KeyELBv2LoadBalancer:      "aws-elbv2-load-balancer",
	KeyRoute53HostedZone:      "aws-route53-hosted-zone",
	KeyCloudFrontDistribution: "aws-cloudfront-distribution",
	KeySQSQueue:               "aws-sqs-queue",
	KeySNSTopic:               "aws-sns-topic",
	KeyDynamoDBTable:          "aws-dynamodb-table",
	KeyECSCluster:             "aws-ecs-cluster",
	KeyECSService:             "aws-ecs-service",
}

// clients bundles the SDK clients (or test doubles) used by scanAll.
type clients struct {
	ec2        EC2API
	rds        RDSAPI
	s3         S3API
	eks        EKSAPI
	lambda     LambdaAPI
	iam        IAMAPI
	elbv2      ELBv2API
	route53    Route53API
	cloudfront CloudFrontAPI
	sqs        SQSAPI
	sns        SNSAPI
	dynamodb   DynamoDBAPI
	ecs        ECSAPI
}

// scanAll runs every service scanner. A failing scanner records its error in
// the manifest and does not stop the others.
func scanAll(ctx context.Context, c clients, region string, inv *inventory.Inventory) {
	scanEC2Instances(ctx, c.ec2, region, inv)
	scanEBSVolumes(ctx, c.ec2, region, inv)
	scanRDSInstances(ctx, c.rds, region, inv)
	scanS3Buckets(ctx, c.s3, region, inv)
	scanEKSClusters(ctx, c.eks, region, inv)
	scanLambdaFunctions(ctx, c.lambda, region, inv)
	scanIAMRoles(ctx, c.iam, region, inv)
	scanVPCSubnets(ctx, c.ec2, region, inv)
	scanVPCSecurityGroups(ctx, c.ec2, region, inv)
	scanELBv2LoadBalancers(ctx, c.elbv2, region, inv)
	scanRoute53Zones(ctx, c.route53, region, inv)
	scanCloudFrontDistributions(ctx, c.cloudfront, region, inv)
	scanSQSQueues(ctx, c.sqs, region, inv)
	scanSNSTopics(ctx, c.sns, region, inv)
	scanDynamoDBTables(ctx, c.dynamodb, region, inv)
	scanECSClusters(ctx, c.ecs, region, inv)
	scanECSServices(ctx, c.ecs, region, inv)
}
